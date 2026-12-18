import { beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const SETTINGS_DDL = `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`;

let installedSkills: Array<{ name: string; description: string; instructions: string }> = [
  { name: "daily-briefing", description: "Briefing playbook.", instructions: "1. Gather. 2. Speak." },
];

vi.mock("@/lib/skills", () => ({
  loadEnabledSkills: vi.fn(async () => installedSkills),
  skillToolName: (name: string) => `skill_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
}));

let chatTools: typeof import("@/lib/chat-tools");

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(SETTINGS_DDL));
  chatTools = await import("@/lib/chat-tools");
});

async function toolNames() {
  const tools = await chatTools.createJarvisTools();
  return Object.keys(tools).sort();
}

describe("jarvis tool registry", () => {
  it("exposes every core tool family", async () => {
    const names = await toolNames();
    for (const expected of [
      "get_news",
      "web_search",
      "read_web_page",
      "get_weather",
      "add_note",
      "search_notes",
      "add_todo",
      "complete_todo",
      "list_todos",
      "add_event",
      "list_events",
      "list_recent_emails",
      "read_email",
      "create_email_draft",
      "sync_email_history",
      "make_quiz",
      "remember",
      "search_memory",
      "list_calendar_events",
      "search_calendar_events",
      "create_calendar_event",
      "list_tasks",
      "add_task",
      "search_documents",
      "generate_image",
      "generate_video",
      "check_video",
      "set_reminder",
      "create_schedule",
      "search_history",
    ]) {
      expect(names).toContain(expected);
    }
  });

  it("maps installed skills to skill_<name> tools", async () => {
    const names = await toolNames();
    expect(names).toContain("skill_daily_briefing");
  });

  it("hides run_code when code execution is disabled", async () => {
    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ codeExecution: false });
    expect(await toolNames()).not.toContain("run_code");
  });

  it("adds run_code when code execution is enabled", async () => {
    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ codeExecution: true });
    expect(await toolNames()).toContain("run_code");
  });

  it("executes run_code in a real Node subprocess", async () => {
    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ codeExecution: true });
    const tools = await chatTools.createJarvisTools();
    if (!tools.run_code) throw new Error("run_code tool missing");
    const result = (await tools.run_code.execute!({ code: "console.log(String(2 + 2))" }, {} as never)) as {
      output?: string;
    };
    expect(result.output).toBe("4");
  });

  it("reports child-process errors instead of throwing", async () => {
    const tools = await chatTools.createJarvisTools();
    if (!tools.run_code) throw new Error("run_code tool missing");
    const result = (await tools.run_code.execute!({ code: "throw new Error('boom')" }, {} as never)) as {
      error?: string;
    };
    expect(result.error).toContain("boom");
  });

  it("run_code denies network imports (S2)", async () => {
    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ codeExecution: true });
    const tools = await chatTools.createJarvisTools();
    if (!tools.run_code) throw new Error("run_code tool missing");
    const result = (await tools.run_code.execute!(
      { code: "try { await import('node:http'); console.log('LEAK'); } catch (e) { console.log('DENIED: ' + e.message); }" },
      {} as never,
    )) as { output?: string };
    expect(result.output).toContain("DENIED: Network access denied: node:http");
  });

  it("run_code denies process.getBuiltinModule escape (S2)", async () => {
    // Self-sufficient: must not depend on a preceding test flipping the
    // persistent codeExecution setting.
    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ codeExecution: true });
    const tools = await chatTools.createJarvisTools();
    if (!tools.run_code) throw new Error("run_code tool missing");
    const result = (await tools.run_code.execute!(
      { code: "try { process.getBuiltinModule('node:https'); console.log('LEAK'); } catch (e) { console.log('DENIED'); }" },
      {} as never,
    )) as { output?: string };
    expect(result.output).toBe("DENIED");
  });

  it("flagging a disabled skill removes its tool on next build", async () => {
    installedSkills = [];
    expect(await toolNames()).not.toContain("skill_daily_briefing");
    installedSkills = [{ name: "email-triage", description: "d", instructions: "i" }];
    expect(await toolNames()).toContain("skill_email_triage");
    installedSkills = [
      { name: "daily-briefing", description: "Briefing playbook.", instructions: "1. Gather. 2. Speak." },
    ];
  });

  it("get_weather surfaces the no-location error through the tool result", async () => {
    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ location: "" });
    const tools = await chatTools.createJarvisTools();
    await expect(tools.get_weather.execute!({}, {} as never)).rejects.toThrow("No location set");
  });
});
