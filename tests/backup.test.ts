import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = [
  `CREATE TABLE todos (id SERIAL PRIMARY KEY, text TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ)`,
  `CREATE TABLE notes (id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE memories (id SERIAL PRIMARY KEY, content TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'agent', embedding JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE events (id SERIAL PRIMARY KEY, title TEXT NOT NULL, start_at TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE reminders (id SERIAL PRIMARY KEY, text TEXT NOT NULL, due_at TIMESTAMPTZ NOT NULL, fired BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT '', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

const TABLES = ["todos", "notes", "memories", "events", "reminders"];

const GOOD_BACKUP = {
  version: 1 as const,
  exportedAt: new Date().toISOString(),
  todos: [{ text: "Water the plants", done: false }],
  notes: [{ title: "Arc reactor", body: "Palladium-free" }],
  memories: [{ content: "User likes coffee", source: "user" as const }],
  events: [{ title: "Stark Expo", startAt: new Date("2030-01-01T10:00:00Z").toISOString(), notes: "" }],
  reminders: [{ text: "Charge suit", dueAt: new Date("2030-01-02T08:00:00Z").toISOString() }],
  settings: {
    baseUrl: "https://provider.example/v1",
    model: "mock-1",
    ttsVoice: "",
    location: "",
    rssFeeds: [] as string[],
    imageMode: "programmatic",
    imageModel: "",
    videoModel: "",
    embeddingsModel: "",
  },
};

let backup: typeof import("@/lib/backup");

// Dynamic imports: DATABASE_URL must be set before @/db initializes its PGlite
// connection, so module loading cannot happen statically.
beforeAll(async () => {
  const { db } = await import("@/db");
  for (const ddl of DDL) await db.execute(sql.raw(ddl));
  backup = await import("@/lib/backup");
});

beforeEach(async () => {
  const { db } = await import("@/db");
  for (const t of [...TABLES, "settings"]) await db.execute(sql.raw(`DELETE FROM ${t}`));
});

describe("backup round-trip", () => {
  it("restores all collections and reports counts", async () => {
    const { counts } = await backup.importBackup(GOOD_BACKUP);
    expect(counts).toEqual({ todos: 1, notes: 1, memories: 1, events: 1, reminders: 1 });
    const out = await backup.exportBackup();
    expect(out.todos).toEqual([{ text: "Water the plants", done: false }]);
    expect(out.notes).toEqual([{ title: "Arc reactor", body: "Palladium-free" }]);
    expect(out.memories).toEqual([{ content: "User likes coffee", source: "user" }]);
    expect(out.events).toHaveLength(1);
    expect(out.reminders).toHaveLength(1);
  });

  it("preserves the stored API key (secrets never overwritten by restore)", async () => {
    const { db } = await import("@/db");
    const { settings } = await import("@/db/schema");
    await db.insert(settings).values({ id: 1, apiKey: "sk-secret-do-not-lose" });
    await backup.importBackup({ ...GOOD_BACKUP, settings: { ...GOOD_BACKUP.settings, baseUrl: "https://new.example/v1" } });
    const row = (await db.select().from(settings))[0];
    expect(row.apiKey).toBe("sk-secret-do-not-lose");
    expect(row.baseUrl).toBe("https://new.example/v1");
  });

  it("rejects a malformed backup without wiping existing data", async () => {
    await backup.importBackup(GOOD_BACKUP);
    await expect(
      backup.importBackup({ ...GOOD_BACKUP, events: [{ title: "bad", startAt: "garbage", notes: "" }] }),
    ).rejects.toThrow(/malformed/);
    const out = await backup.exportBackup();
    // pre-restore data survives — validation happens before any delete
    expect(out.todos).toEqual([{ text: "Water the plants", done: false }]);
    expect(out.reminders).toHaveLength(1);
  });

  it("rejects non-array collections and non-string item fields", async () => {
    await expect(backup.importBackup({ ...GOOD_BACKUP, todos: null as never })).rejects.toThrow(/must be an array/);
    await expect(backup.importBackup({ ...GOOD_BACKUP, todos: [null as never] })).rejects.toThrow(/malformed/);
    await expect(
      backup.importBackup({ ...GOOD_BACKUP, memories: [{ content: 42, source: "user" } as never] }),
    ).rejects.toThrow(/malformed/);
  });

  it("accepts omitted collections (empty restore)", async () => {
    await backup.importBackup(GOOD_BACKUP);
    await backup.importBackup({ ...GOOD_BACKUP, todos: [], notes: [], memories: [], events: [], reminders: [] });
    const out = await backup.exportBackup();
    expect(out.todos).toEqual([]);
    expect(out.reminders).toEqual([]);
  });
});
