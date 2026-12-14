import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = [
  `CREATE TABLE todos (id SERIAL PRIMARY KEY, text TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ)`,
  `CREATE TABLE notes (id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE memories (id SERIAL PRIMARY KEY, content TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'agent', persona_id INTEGER, embedding JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE events (id SERIAL PRIMARY KEY, title TEXT NOT NULL, start_at TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE reminders (id SERIAL PRIMARY KEY, text TEXT NOT NULL, due_at TIMESTAMPTZ NOT NULL, fired BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE generated_images (id SERIAL PRIMARY KEY, prompt TEXT NOT NULL, mode TEXT NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT '', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE providers (id SERIAL PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'other', base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, reasoning_capable BOOLEAN NOT NULL DEFAULT FALSE, context_window INTEGER NOT NULL DEFAULT 8192, params JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

const TABLES = ["todos", "notes", "memories", "events", "reminders", "generated_images", "providers"];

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

  it("exports generated images verbatim", async () => {
    const { db } = await import("@/db");
    const { generatedImages } = await import("@/db/schema");
    await db.insert(generatedImages).values([
      {
        prompt: "arc reactor blueprint",
        mode: "programmatic",
        mime: "image/svg+xml",
        data: "<svg>blueprint</svg>",
        createdAt: new Date("2030-03-01T12:00:00Z"),
      },
      {
        prompt: "suit up",
        mode: "model",
        mime: "image/png",
        data: "c3VpdA==",
        createdAt: new Date("2030-03-02T08:30:00Z"),
      },
    ]);
    const out = await backup.exportBackup();
    expect(out.images).toEqual([
      {
        prompt: "arc reactor blueprint",
        mode: "programmatic",
        mime: "image/svg+xml",
        data: "<svg>blueprint</svg>",
        createdAt: "2030-03-01T12:00:00.000Z",
      },
      {
        prompt: "suit up",
        mode: "model",
        mime: "image/png",
        data: "c3VpdA==",
        createdAt: "2030-03-02T08:30:00.000Z",
      },
    ]);
  });

  it("restores generated images (wipes old rows, round-trips fields)", async () => {
    const { db } = await import("@/db");
    const { generatedImages } = await import("@/db/schema");
    await db.insert(generatedImages).values({ prompt: "stale", mode: "model", mime: "image/png", data: "old" });
    const { counts } = await backup.importBackup({
      ...GOOD_BACKUP,
      images: [
        { prompt: "repulsor", mode: "model", mime: "image/png", data: "cmVwdWxzb3I=", createdAt: "2030-04-01T09:00:00Z" },
        { prompt: "hud", mode: "programmatic", mime: "image/svg+xml", data: "<svg>hud</svg>" },
      ],
    });
    expect(counts.todos).toBe(1); // import itself completed
    const rows = await db.select().from(generatedImages).orderBy(generatedImages.id);
    expect(rows).toHaveLength(2); // "stale" wiped, both backup rows inserted
    expect(rows[0]).toMatchObject({ prompt: "repulsor", mode: "model", mime: "image/png", data: "cmVwdWxzb3I=" });
    expect(rows[0].createdAt.toISOString()).toBe("2030-04-01T09:00:00.000Z");
    expect(rows[1]).toMatchObject({ prompt: "hud", mode: "programmatic", mime: "image/svg+xml", data: "<svg>hud</svg>" });
  });

  it("rejects an image entry with an unknown mode before wiping existing images", async () => {
    const { db } = await import("@/db");
    const { generatedImages } = await import("@/db/schema");
    await db
      .insert(generatedImages)
      .values({ prompt: "keep me", mode: "programmatic", mime: "image/svg+xml", data: "<svg>keep</svg>" });
    await expect(
      backup.importBackup({
        ...GOOD_BACKUP,
        images: [{ prompt: "x", mode: "hologram", mime: "image/png", data: "zz" } as never],
      }),
    ).rejects.toThrow(/malformed/);
    // validate-before-wipe: the original image must survive the failed restore
    const rows = await db.select().from(generatedImages);
    expect(rows).toHaveLength(1);
    expect(rows[0].prompt).toBe("keep me");
  });

  it("legacy backup without an images field imports fine and leaves images untouched", async () => {
    const { db } = await import("@/db");
    const { generatedImages } = await import("@/db/schema");
    await db
      .insert(generatedImages)
      .values({ prompt: "survivor", mode: "model", mime: "image/png", data: "c3VydA==" });
    await backup.importBackup(GOOD_BACKUP); // no images field
    const rows = await db.select().from(generatedImages);
    expect(rows).toHaveLength(1);
    expect(rows[0].prompt).toBe("survivor");
    expect((await backup.exportBackup()).todos).toEqual([{ text: "Water the plants", done: false }]);
  });

  it("exports provider profiles without api keys and restores them keeping stored keys", async () => {
    const { db } = await import("@/db");
    const { providers, settings } = await import("@/db/schema");
    await db.insert(settings).values({ id: 1 });
    const [a, b] = await db
      .insert(providers)
      .values([
        { name: "OpenRouter", kind: "openrouter", baseUrl: "https://openrouter.ai/api/v1", apiKey: "sk-or-secret", model: "x/y", params: { temperature: 0.3 } },
        { name: "Groq", kind: "groq", baseUrl: "https://api.groq.com/openai/v1", apiKey: "gsk-secret", visionCapable: true },
      ])
      .returning();
    await db.update(settings).set({ activeProviderId: b.id });

    const out = await backup.exportBackup();
    expect(JSON.stringify(out)).not.toMatch(/sk-or-secret|gsk-secret/);
    expect(out.providers).toHaveLength(2);
    expect(out.providers?.[0]).toMatchObject({ name: "OpenRouter", model: "x/y", params: { temperature: 0.3 }, active: false });
    expect(out.providers?.[1]).toMatchObject({ name: "Groq", visionCapable: true, active: true });
    expect(out.providers?.[0]).not.toHaveProperty("apiKey");

    await backup.importBackup(out);
    const rows = await db.select().from(providers).orderBy(providers.id);
    expect(rows.map((r) => [r.name, r.apiKey])).toEqual([
      ["OpenRouter", "sk-or-secret"],
      ["Groq", "gsk-secret"],
    ]);
    expect(rows[0].id).not.toBe(a.id); // re-inserted
    const s = (await db.select().from(settings))[0];
    expect(s.activeProviderId).toBe(rows[1].id);
  });

  it("legacy backup without a providers field leaves profiles untouched", async () => {
    const { db } = await import("@/db");
    const { providers } = await import("@/db/schema");
    await db.insert(providers).values({ name: "Keep", baseUrl: "https://k.example/v1", apiKey: "k" });
    await backup.importBackup(GOOD_BACKUP);
    expect((await db.select().from(providers)).map((r) => r.name)).toEqual(["Keep"]);
  });

  it("restore skips profiles when the providers table is missing (pre-push deploy)", async () => {
    const { db } = await import("@/db");
    const providersDdl = DDL.find((d) => d.includes("CREATE TABLE providers")) as string;
    await db.execute(sql.raw("DROP TABLE providers"));
    try {
      const { counts } = await backup.importBackup({
        ...GOOD_BACKUP,
        providers: [
          {
            name: "Groq",
            kind: "groq",
            baseUrl: "https://api.groq.com/openai/v1",
            model: "",
            embeddingsModel: "",
            imageModel: "",
            videoModel: "",
            visionCapable: false,
            toolCapable: true,
            reasoningCapable: false,
            contextWindow: 8192,
            params: {},
            active: true,
          },
        ],
      });
      expect(counts.todos).toBe(1); // the rest of the restore went through
      expect((await backup.exportBackup()).providers).toBeUndefined();
    } finally {
      await db.execute(sql.raw(providersDdl));
    }
  });
});
