import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

// @/db and @/lib/bootstrap are imported lazily on purpose — DATABASE_URL=
// "pglite:" must be set before the module graph initializes its connection.
// The first test intentionally runs before any tables exist.

// Bootstrap degradation: with NO tables at all, loadChatBootstrap must not
// throw — every read (transcript, settings, events) degrades to empty with
// storageError set so the UI can render its banner.

let bootstrap: typeof import("@/lib/bootstrap");

beforeAll(async () => {
  bootstrap = await import("@/lib/bootstrap");
});

describe("loadChatBootstrap degradation", () => {
  it("reports storageError instead of throwing when tables are missing", async () => {
    const boot = await bootstrap.loadChatBootstrap();
    expect(boot.storageError).toBe(true);
    expect(boot.messages).toEqual([]);
    expect(boot.model).toBe("");
    expect(boot.visionCapable).toBe(false);
    expect(boot.cloudStt).toBe(false);
    expect(boot.nextEvent).toBeNull();
  });

  it("loads normally once the tables exist", async () => {
    const { db } = await import("@/db");
    await db.execute(sql.raw(`CREATE TABLE IF NOT EXISTS messages (id SERIAL PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL, parts JSONB, variant_of INTEGER, selected BOOLEAN NOT NULL DEFAULT TRUE, conversation_id INTEGER, meta JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`));
    await db.execute(sql.raw(`CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT 'test-model', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`));
    await db.execute(sql.raw(`INSERT INTO settings (id, model) VALUES (1, 'test-model') ON CONFLICT (id) DO UPDATE SET model = 'test-model'`));
    await db.execute(sql.raw(`CREATE TABLE IF NOT EXISTS events (id SERIAL PRIMARY KEY, title TEXT NOT NULL, start_at TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`));

    const boot = await bootstrap.loadChatBootstrap();
    expect(boot.storageError).toBe(false);
    expect(boot.model).toBe("test-model");
  });
});
