import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '["https://feeds.bbci.co.uk/news/world/rss.xml","https://www.theguardian.com/world/rss"]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`;

let settings: typeof import("@/lib/settings");

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(DDL));
  settings = await import("@/lib/settings");
});

describe("settings store", () => {
  it("auto-creates the single row with sane defaults", async () => {
    const s = await settings.getSettings();
    expect(s.baseUrl).toBe("");
    expect(s.model).toBe("");
    expect(s.toolCapable).toBe(true);
    expect(s.codeExecution).toBe(false);
    expect(s.ttsVoice).toBe("bm_daniel");
    expect(s.location).toBe("");
    expect(s.rssFeeds.length).toBeGreaterThan(0);
    expect(Array.isArray(s.rssFeeds)).toBe(true);
  });

  it("round-trips every updatable field", async () => {
    await settings.updateSettings({
      baseUrl: "https://api.example.com/v1/",
      apiKey: "sk-test",
      model: "test-model",
      visionCapable: true,
      toolCapable: false,
      codeExecution: true,
      ttsVoice: "en-GB-SoniaNeural",
      sttApiKey: "gsk_x",
      location: "Dhaka",
      embeddingsModel: "text-embedding-3-small",
      imageMode: "model",
      imageModel: "img-1",
      videoModel: "vid-1",
      vapidPublicKey: "pub",
      vapidPrivateKey: "priv",
      disabledSkills: '["email-triage"]',
      rssFeeds: ["https://example.com/rss"],
    });
    const s = await settings.getSettings();
    // Trailing slashes are stripped from the base URL.
    expect(s.baseUrl).toBe("https://api.example.com/v1");
    expect(s.apiKey).toBe("sk-test");
    expect(s.model).toBe("test-model");
    expect(s.visionCapable).toBe(true);
    expect(s.toolCapable).toBe(false);
    expect(s.codeExecution).toBe(true);
    expect(s.ttsVoice).toBe("en-GB-SoniaNeural");
    expect(s.sttApiKey).toBe("gsk_x");
    expect(s.location).toBe("Dhaka");
    expect(s.embeddingsModel).toBe("text-embedding-3-small");
    expect(s.imageMode).toBe("model");
    expect(s.imageModel).toBe("img-1");
    expect(s.videoModel).toBe("vid-1");
    expect(s.vapidPublicKey).toBe("pub");
    expect(s.vapidPrivateKey).toBe("priv");
    expect(s.disabledSkills).toBe('["email-triage"]');
    expect(s.rssFeeds).toEqual(["https://example.com/rss"]);
  });

  it("tolerates corrupt rssFeeds JSON by keeping defaults", async () => {
    const { db } = await import("@/db");
    await db.execute(sql.raw(`UPDATE settings SET rss_feeds = 'not-json' WHERE id = 1`));
    const s = await settings.getSettings();
    expect(Array.isArray(s.rssFeeds)).toBe(true);
    expect(s.rssFeeds.length).toBeGreaterThan(0);
  });

  it("partial patches leave other fields intact", async () => {
    const before = await settings.getSettings();
    await settings.updateSettings({ location: "Tokyo" });
    const after = await settings.getSettings();
    expect(after.location).toBe("Tokyo");
    expect(after.model).toBe(before.model);
    expect(after.embeddingsModel).toBe(before.embeddingsModel);
  });
});
