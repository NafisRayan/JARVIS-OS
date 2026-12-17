import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";

vi.mock("@/lib/route-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/route-auth")>()),
  requireSession: vi.fn(async () => true),
  requireOwner: vi.fn(async () => true),
}));
process.env.DATABASE_URL = "pglite:";

const DDL = `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`;

// Regression for QA-1: the PUT route must forward EVERY Settings field —
// a partial allowlist silently drops user input.
// NOTE: @/db is imported lazily below on purpose — DATABASE_URL=pglite: must be
// set before the module graph loads (intentional module-loading boundary test).
let route: typeof import("@/app/api/settings/route");

function putRequest(body: unknown) {
  return new Request("http://localhost:3000/api/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(DDL));
  route = await import("@/app/api/settings/route");
});

describe("PUT /api/settings", () => {
  beforeEach(async () => {
    const { db } = await import("@/db");
    await db.execute(sql.raw("DELETE FROM settings"));
  });

  it("persists every Settings field sent by the client", async () => {
    const res = await route.PUT(
      putRequest({
        baseUrl: "https://api.example.com/v1/",
        apiKey: "sk-1",
        model: "m-1",
        visionCapable: true,
        toolCapable: false,
        ttsVoice: "en-GB-SoniaNeural",
        sttApiKey: "gsk_x",
        codeExecution: true,
        location: "Dhaka",
        embeddingsModel: "text-embedding-3-small",
        imageMode: "model",
        imageModel: "img-1",
        videoModel: "vid-1",
        vapidPublicKey: "pub-1",
        vapidPrivateKey: "priv-1",
        disabledSkills: '["email-triage"]',
        rssFeeds: ["https://a.example/rss"],
      }),
    );
    expect(res.status).toBe(200);
    const saved = (await (res as Response).json()) as Record<string, unknown>;
    expect(saved.baseUrl).toBe("https://api.example.com/v1");
    // Keys are write-only: never echoed, only flagged.
    expect(saved.apiKey).toBe("");
    expect(saved.apiKeySet).toBe(true);
    expect(saved.model).toBe("m-1");
    expect(saved.visionCapable).toBe(true);
    expect(saved.toolCapable).toBe(false);
    expect(saved.ttsVoice).toBe("en-GB-SoniaNeural");
    expect(saved.sttApiKey).toBe("");
    expect(saved.sttApiKeySet).toBe(true);
    expect(saved.codeExecution).toBe(true);
    expect(saved.location).toBe("Dhaka");
    expect(saved.embeddingsModel).toBe("text-embedding-3-small");
    expect(saved.imageMode).toBe("model");
    expect(saved.imageModel).toBe("img-1");
    expect(saved.videoModel).toBe("vid-1");
    // VAPID keys are server-generated: PUT ignores them, GET hides the private one.
    expect(saved).not.toHaveProperty("vapidPrivateKey");
    expect(saved.disabledSkills).toBe('["email-triage"]');
    expect(saved.rssFeeds).toEqual(["https://a.example/rss"]);
  });

  it("returns the persisted values on a follow-up GET", async () => {
    await route.PUT(
      putRequest({
        baseUrl: "http://localhost:20128/v1",
        apiKey: "roxy",
        model: "openrouter/z-ai/glm-4.7-flash",
        location: "Dhaka",
        embeddingsModel: "",
        disabledSkills: "[]",
        vapidPublicKey: "p",
        vapidPrivateKey: "q",
        sttApiKey: "",
      }),
    );
    const res = await route.GET();
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.location).toBe("Dhaka");
    expect(body.model).toBe("openrouter/z-ai/glm-4.7-flash");
    expect(body.disabledSkills).toBe("[]");
    expect(body.apiKey).toBe("");
    expect(body.apiKeySet).toBe(true);
    expect(body).not.toHaveProperty("vapidPrivateKey");
  });

  it("rejects a non-JSON body with 400", async () => {
    const res = await route.PUT(
      new Request("http://localhost:3000/api/settings", {
        method: "PUT",
        body: "not-json{",
        headers: { "content-type": "application/json" },
      }),
    );
    expect(res.status).toBe(400);
  });
});

describe("PUT /api/settings secrets", () => {
  afterEach(async () => {
    const { db } = await import("@/db");
    await db.execute(sql.raw("DELETE FROM settings"));
  });

  it("keeps a saved key when the client sends an empty one", async () => {
    await route.PUT(putRequest({ apiKey: "sk-keep" }));
    await route.PUT(putRequest({ apiKey: "", model: "m-2" }));
    const { getSettings } = await import("@/lib/settings");
    const s = await getSettings();
    expect(s.apiKey).toBe("sk-keep");
    expect(s.model).toBe("m-2");
  });
});

describe("GET /api/settings", () => {
  it("auto-creates defaults when the row is missing", async () => {
    const res = await route.GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { model: string; toolCapable: boolean };
    expect(body.model).toBe("");
    expect(body.toolCapable).toBe(true);
  });
});
