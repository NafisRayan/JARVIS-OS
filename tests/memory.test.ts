import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = [
  `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE memories (id SERIAL PRIMARY KEY, content TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'agent', persona_id INTEGER, embedding JSONB, created_at TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE scheduled_tasks (id SERIAL PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'digest', cron TEXT NOT NULL DEFAULT '0 13 * * *', prompt TEXT NOT NULL DEFAULT '', enabled BOOLEAN NOT NULL DEFAULT TRUE, last_run_at TIMESTAMPTZ, last_result TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL)`,
];

let memory: typeof import("@/lib/tools/memory");

beforeAll(async () => {
  const { db } = await import("@/db");
  for (const statement of DDL) {
    await db.execute(sql.raw(statement));
  }
  memory = await import("@/lib/tools/memory");
});

describe("memory tools", () => {
  it("remembers and recalls a fact", async () => {
    const saved = await memory.rememberMemory("The user prefers decaf espresso");
    expect(saved).toHaveProperty("saved", "The user prefers decaf espresso");
    const results = await memory.searchMemories("decaf");
    expect(results.some((r) => r.content.includes("decaf espresso"))).toBe(true);
  });

  it("rejects empty memories", async () => {
    expect(await memory.rememberMemory("   ")).toHaveProperty("error");
  });

  it("searches case-insensitively and lists recent", async () => {
    await memory.rememberMemory("Arc reactor needs maintenance");
    const hit = await memory.searchMemories("ARC REACTOR");
    expect(hit.length).toBeGreaterThan(0);
    const recent = await memory.searchMemories();
    expect(recent.length).toBeGreaterThanOrEqual(2);
  });
});
