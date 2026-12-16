import { beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import type { UIMessage } from "ai";

process.env.DATABASE_URL = "pglite:";

const SETTINGS_DDL = `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`;

vi.mock("@/lib/ai", () => ({
  getChatModel: vi.fn(async () => ({ fake: "model" })),
}));

vi.mock("@/lib/chat-tools", () => ({
  createJarvisTools: vi.fn(async () => ({ dummy_tool: { isDummy: true } })),
  createJarvisToolsWithMeta: vi.fn(async () => ({ tools: { dummy_tool: { isDummy: true } }, gated: new Set<string>(), closeMcp: async () => {} })),
}));

vi.mock("@/lib/tools/memory", () => ({
  recentMemories: vi.fn(async () => ["User prefers decaf espresso"]),
}));

let jarvisAgent: typeof import("@/lib/jarvis-agent");

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(SETTINGS_DDL));
  jarvisAgent = await import("@/lib/jarvis-agent");
});

async function configured(on: boolean) {
  const { updateSettings } = await import("@/lib/settings");
  await updateSettings(
    on
      ? { baseUrl: "https://provider.example/v1", apiKey: "k", model: "m" }
      : { baseUrl: "", apiKey: "", model: "" },
  );
}

describe("createJarvisAgent", () => {
  it("throws a clear error when no provider is configured", async () => {
    await configured(false);
    await expect(jarvisAgent.createJarvisAgent("hi")).rejects.toThrow("AI provider is not configured");
  });

  it("builds a chat agent with the jarvis id", async () => {
    await configured(true);
    const agent = await jarvisAgent.createJarvisAgent("hello");
    expect(agent.id).toBe("jarvis");
  });

  it("builds a research agent with its own id", async () => {
    await configured(true);
    const agent = await jarvisAgent.createJarvisAgent("research X", "research");
    expect(agent.id).toBe("jarvis-research");
  });

  it("skips quiz tool-forcing when the user text has no quiz intent", async () => {
    await configured(true);
    const agent = await jarvisAgent.createJarvisAgent("what time is it?");
    expect(agent.id).toBe("jarvis");
    // No quiz intent means no forced tool choice; agent still constructs.
  });

  it("accepts quiz-intent text without error (forces make_quiz)", async () => {
    await configured(true);
    const agent = await jarvisAgent.createJarvisAgent("give me a quiz about suits");
    expect(agent.id).toBe("jarvis");
  });

  it("quiz forcing persists until make_quiz has actually been called", () => {
    const forced = { toolChoice: { type: "tool" as const, toolName: "make_quiz" } };
    expect(jarvisAgent.quizStepChoice([])).toEqual(forced);
    // A conversational or tool-using step must NOT lift the forcing.
    expect(jarvisAgent.quizStepChoice([{ toolCalls: [] }])).toEqual(forced);
    expect(jarvisAgent.quizStepChoice([{ toolCalls: [{ toolName: "web_search" }] }])).toEqual(forced);
    // Once make_quiz ran, stop forcing (avoids re-generating the quiz per step).
    expect(jarvisAgent.quizStepChoice([{ toolCalls: [{ toolName: "make_quiz" }] }])).toEqual({ toolChoice: "auto" });
    expect(
      jarvisAgent.quizStepChoice([{ toolCalls: [{ toolName: "web_search" }] }, { toolCalls: [{ toolName: "make_quiz" }] }]),
    ).toEqual({ toolChoice: "auto" });
  });

  it("still works with tools disabled in settings", async () => {
    await configured(true);
    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ toolCapable: false });
    const agent = await jarvisAgent.createJarvisAgent("hello");
    expect(agent.id).toBe("jarvis");
    await updateSettings({ toolCapable: true });
  });
});

describe("stripImageParts (non-vision model guard)", () => {
  const img = { type: "file" as const, mediaType: "image/png", url: "data:image/png;base64,AAAA" };

  it("removes image parts, keeps everything else", () => {
    const messages: UIMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "what is this?" }, img] },
      { id: "a1", role: "assistant", parts: [{ type: "text", text: "a reply" }] },
    ];
    const out = jarvisAgent.stripImageParts(messages);
    expect(out[0].parts.some((p) => p.type === "file")).toBe(false);
    expect(out[0].parts).toEqual([{ type: "text", text: "what is this?" }]);
    expect(out[1].parts).toHaveLength(1);
  });

  it("leaves an explanatory placeholder when a message was image-only", () => {
    // An empty user message would 400 at the provider — the turn must stay
    // valid so the conversation keeps working after the attachment.
    const messages: UIMessage[] = [{ id: "u1", role: "user", parts: [img] }];
    const out = jarvisAgent.stripImageParts(messages);
    expect(out[0].parts).toEqual([{ type: "text", text: "[image attachment omitted — this model cannot see images]" }]);
  });

  it("does not mutate the input messages", () => {
    const messages: UIMessage[] = [{ id: "u1", role: "user", parts: [img] }];
    jarvisAgent.stripImageParts(messages);
    expect(messages[0].parts).toEqual([img]);
  });

  it("keeps non-image file parts (they don't trip vision limits)", () => {
    const pdfPart = { type: "file" as const, mediaType: "application/pdf", url: "data:application/pdf;base64,AAAA" };
    const messages: UIMessage[] = [
      { id: "u1", role: "user", parts: [pdfPart, { type: "text", text: "summarize" }] },
    ];
    const out = jarvisAgent.stripImageParts(messages);
    expect(out[0].parts).toHaveLength(2);
    expect(out[0].parts.some((p) => p.type === "file")).toBe(true);
  });
});
