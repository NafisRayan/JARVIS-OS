import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = [
  `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE scheduled_tasks (id SERIAL PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'digest', cron TEXT NOT NULL DEFAULT '0 13 * * *', prompt TEXT NOT NULL DEFAULT '', enabled BOOLEAN NOT NULL DEFAULT TRUE, last_run_at TIMESTAMPTZ, last_result TEXT NOT NULL DEFAULT '', last_audio TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE messages (id SERIAL PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL, parts JSONB, variant_of INTEGER, selected BOOLEAN NOT NULL DEFAULT TRUE, conversation_id INTEGER, meta JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE usage_log (id SERIAL PRIMARY KEY, route TEXT NOT NULL, model TEXT NOT NULL DEFAULT '', prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0, duration_ms INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

vi.mock("@/lib/ai", () => ({ getChatModel: vi.fn(async () => ({ fake: "model" })) }));
vi.mock("ai", () => ({
  generateText: vi.fn(),
}));
vi.mock("@/lib/tts", () => ({
  synthesizeSpeech: vi.fn(async () => Buffer.from("FAKEMP3")),
}));
vi.mock("@/lib/push", () => ({
  sendPushToAll: vi.fn(async () => 1),
}));
vi.mock("@/lib/tools/news", () => ({ fetchFeeds: vi.fn(async () => []) }));
vi.mock("@/lib/tools/personal", () => ({
  listTodos: vi.fn(async () => "[]"),
  listEvents: vi.fn(async () => "[]"),
  searchNotes: vi.fn(async () => "[]"),
}));
vi.mock("@/lib/tools/gmail", () => ({ isConnected: vi.fn(async () => false), listRecentEmails: vi.fn(async () => []) }));
vi.mock("@/lib/tools/memory", () => ({ searchMemories: vi.fn(async () => []), recentMemories: vi.fn(async () => []) }));

import { generateText } from "ai";
const generateTextMock = vi.mocked(generateText);

let scheduler: typeof import("@/lib/scheduler");
let schema: typeof import("@/db/schema");
let db: import("@/db").Database;

beforeAll(async () => {
  const mod = await import("@/db");
  db = mod.db;
  for (const ddl of DDL) await db.execute(sql.raw(ddl));
  scheduler = await import("@/lib/scheduler");
  schema = await import("@/db/schema");
});

beforeEach(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw("DELETE FROM scheduled_tasks"));
  await db.execute(sql.raw("DELETE FROM messages"));
  await db.execute(sql.raw("DELETE FROM usage_log"));
  generateTextMock.mockReset();
  generateTextMock.mockResolvedValue({
    text: "REPORT TEXT",
    totalUsage: { inputTokens: 7, outputTokens: 3 },
  } as never);
});

describe("scheduler execution", () => {
  it("seeds the default Morning digest task when the table is empty", async () => {
    await scheduler.runDueTasks();
    const rows = await db.select().from(schema.scheduledTasks);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Morning digest", kind: "digest", enabled: true });
  });

  it("does not duplicate the seed on repeated runs", async () => {
    await scheduler.runDueTasks();
    await scheduler.runDueTasks();
    const rows = await db.select().from(schema.scheduledTasks);
    expect(rows).toHaveLength(1);
  });

  async function seededTaskId(): Promise<number> {
    await scheduler.runDueTasks(); // seed
    const rows = await db.select().from(schema.scheduledTasks);
    return rows[0].id;
  }

  it("runTask composes via the LLM and persists report, audio and chat history", async () => {
    const id = await seededTaskId();
    const result = await scheduler.runTask(id);
    expect(result.ok).toBe(true);
    expect(result.result).toBe("REPORT TEXT");
    const rows = await db.select().from(schema.scheduledTasks);
    expect(rows[0].lastResult).toBe("REPORT TEXT");
    expect(rows[0].lastAudio).toBe(Buffer.from("FAKEMP3").toString("base64"));
    const history = await db.select().from(schema.messages);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ role: "assistant", content: "REPORT TEXT" });
    const usage = await db.select().from(schema.usageLog);
    expect(usage).toHaveLength(1);
    expect(usage[0].route).toContain("Morning digest");
    expect(usage[0].promptTokens).toBe(7);
  });

  it("isolates failures: errors land in lastResult without touching chat history", async () => {
    generateTextMock.mockRejectedValue(new Error("provider exploded"));
    const id = await seededTaskId();
    const result = await scheduler.runTask(id);
    expect(result.ok).toBe(false);
    expect(result.result).toContain("provider exploded");
    const rows = await db.select().from(schema.scheduledTasks);
    expect(rows[0].lastResult).toContain("provider exploded");
    expect(rows[0].lastAudio).toBeNull();
    const history = await db.select().from(schema.messages);
    expect(history).toHaveLength(0);
  });

  it("skips disabled tasks", async () => {
    const id = await seededTaskId();
    await scheduler.runTask(id); // generate lastRunAt inside the current window
    generateTextMock.mockClear();
    await db.update(schema.scheduledTasks).set({ enabled: false }).where(sql`id = ${id}`);
    const results = await scheduler.runDueTasks();
    expect(results).toHaveLength(0);
    expect(generateTextMock).not.toHaveBeenCalled();
  });

  it("claims due tasks so back-to-back cron invocations run them once", async () => {
    const id = await seededTaskId();
    // Every-minute cron with a 2-minute-stale lastRunAt → due on this tick.
    await db
      .update(schema.scheduledTasks)
      .set({ cron: "* * * * *", lastRunAt: new Date(Date.now() - 2 * 60_000) })
      .where(sql`id = ${id}`);
    const first = await scheduler.runDueTasks();
    expect(first).toHaveLength(1);
    expect(first[0].ok).toBe(true);
    // A second invocation before the next schedule slot must not re-run the
    // same slot (the claim advanced lastRunAt before the task executed).
    const second = await scheduler.runDueTasks();
    expect(second).toHaveLength(0);
    expect(generateTextMock).toHaveBeenCalledTimes(1);
    const rows = await db.select().from(schema.scheduledTasks);
    expect(rows[0].lastRunAt).not.toBeNull();
  });
});
