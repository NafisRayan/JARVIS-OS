import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import type { Database } from "@/db";

process.env.DATABASE_URL = "pglite:";

const SETTINGS_DDL = `CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`;
const RULES_DDL = `CREATE TABLE IF NOT EXISTS automation_rules (id SERIAL PRIMARY KEY, name TEXT NOT NULL, when_text TEXT NOT NULL, then_text TEXT NOT NULL, trigger_source TEXT, enabled BOOLEAN NOT NULL DEFAULT TRUE, last_checked_at TIMESTAMPTZ, last_result TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
const RUNS_DDL = `CREATE TABLE IF NOT EXISTS automation_runs (id SERIAL PRIMARY KEY, rule_id INTEGER NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE, ok BOOLEAN NOT NULL, result TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;

// runRule builds a ToolLoopAgent and calls generate() once per evaluation.
const aiMocks = vi.hoisted(() => ({ generate: vi.fn() }));

vi.mock("@/lib/ai", () => ({ getChatModel: vi.fn(async () => ({ fake: "model" })) }));
vi.mock("@/lib/chat-tools", () => ({ createJarvisTools: vi.fn(async () => null) }));
vi.mock("ai", () => ({
  ToolLoopAgent: vi.fn(() => ({ generate: aiMocks.generate })),
  stepCountIs: vi.fn(),
}));

let automations: typeof import("@/lib/automations");
let schema: typeof import("@/db/schema");
let db: Database;

beforeAll(async () => {
  const mod = await import("@/db");
  db = mod.db;
  for (const ddl of [SETTINGS_DDL, RULES_DDL, RUNS_DDL]) await db.execute(sql.raw(ddl));
  automations = await import("@/lib/automations");
  schema = await import("@/db/schema");
});

beforeEach(async () => {
  // The missing-table test drops automation_runs; recreate before each test.
  await db.execute(sql.raw(RUNS_DDL));
  await db.execute(sql.raw("DELETE FROM automation_runs"));
  await db.execute(sql.raw("DELETE FROM automation_rules"));
  aiMocks.generate.mockReset();
  aiMocks.generate.mockResolvedValue({ text: "RULE RAN" });
});

async function seedRule(
  overrides: Partial<{ name: string; whenText: string; thenText: string; triggerSource: string | null; enabled: boolean }> = {},
) {
  const [row] = await db
    .insert(schema.automationRules)
    .values({
      name: overrides.name ?? "Rule",
      whenText: overrides.whenText ?? "when condition",
      thenText: overrides.thenText ?? "then action",
      triggerSource: overrides.triggerSource ?? null,
      enabled: overrides.enabled ?? true,
    })
    .returning();
  return row;
}

describe("webhook-triggered rules", () => {
  it("runs only enabled rules whose triggerSource matches, normalizing case", async () => {
    const match = await seedRule({ name: "Match", triggerSource: "github" });
    await seedRule({ name: "Other source", triggerSource: "rss" });
    await seedRule({ name: "Disabled", triggerSource: "github", enabled: false });
    await seedRule({ name: "No source", triggerSource: null });

    const runs = await automations.runTriggeredRules("GitHub"); // hook sources arrive mixed-case
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ id: match.id, name: "Match", ok: true, result: "RULE RAN" });
    expect(aiMocks.generate).toHaveBeenCalledTimes(1);
  });

  it("skips rules already checked within the 60s claim window", async () => {
    const r = await seedRule({ triggerSource: "ci" });
    // Simulate a claim by a concurrent delivery: lastCheckedAt moments ago.
    await db.update(schema.automationRules).set({ lastCheckedAt: new Date(Date.now() - 5_000) }).where(sql`id = ${r.id}`);

    const runs = await automations.runTriggeredRules("ci");
    expect(runs).toEqual([]);
    expect(aiMocks.generate).not.toHaveBeenCalled();
  });

  it("a second overlapping delivery does not double-run the rule", async () => {
    await seedRule({ triggerSource: "ci", name: "CI" });
    const first = await automations.runTriggeredRules("ci");
    expect(first).toHaveLength(1);
    const second = await automations.runTriggeredRules("ci");
    expect(second).toEqual([]);
    expect(aiMocks.generate).toHaveBeenCalledTimes(1);
  });

  it("does not throw when automation_runs is missing (pre-push database)", async () => {
    const r = await seedRule({ triggerSource: "gh", name: "GH" });
    await db.execute(sql.raw("DROP TABLE automation_runs"));
    try {
      const runs = await automations.runTriggeredRules("gh");
      expect(runs).toHaveLength(1); // rule still executed, only history lost
      expect(runs[0]).toMatchObject({ id: r.id, name: "GH", ok: true });
      expect(await automations.runTriggeredRules("no-such-source")).toEqual([]);
    } finally {
      await db.execute(sql.raw(RUNS_DDL)); // restore for later tests
    }
  });
});

describe("run history (automation_runs)", () => {
  it("runRule records an ok run row", async () => {
    const r = await seedRule({ name: "Pay bills" });
    const res = await automations.runRule(r.id);
    expect(res).toEqual({ ok: true, result: "RULE RAN" });
    const runs = await db.select().from(schema.automationRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ ruleId: r.id, ok: true, result: "RULE RAN" });
  });

  it("runRule records a failed run row with the error", async () => {
    aiMocks.generate.mockRejectedValue(new Error("provider exploded"));
    const r = await seedRule({});
    const res = await automations.runRule(r.id);
    expect(res.ok).toBe(false);
    const runs = await db.select().from(schema.automationRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0].ruleId).toBe(r.id);
    expect(runs[0].ok).toBe(false);
    expect(runs[0].result).toContain("provider exploded");
  });

  it("run history clips results to 2000 characters", async () => {
    aiMocks.generate.mockResolvedValue({ text: "x".repeat(2500) });
    const r = await seedRule({});
    await automations.runRule(r.id);
    const runs = await db.select().from(schema.automationRuns);
    expect(runs[0].result).toHaveLength(2000);
  });
});
