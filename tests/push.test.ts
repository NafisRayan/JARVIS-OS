import type * as PushModule from "@/lib/push";
import type * as SchemaModule from "@/db/schema";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`;

const sendNotification = vi.fn();
const generateVAPIDKeys = vi.fn(() => ({
  publicKey: "PUB_KEY_1",
  privateKey: "PRIV_KEY_1",
}));

vi.mock("web-push", () => ({
  default: { generateVAPIDKeys, sendNotification },
  generateVAPIDKeys,
  sendNotification,
}));

let push: typeof PushModule;
let schema: typeof SchemaModule;

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(DDL));
  await db.execute(
    sql.raw(`CREATE TABLE push_subscriptions (id SERIAL PRIMARY KEY, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, user_agent TEXT NOT NULL DEFAULT '', device_id INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`),
  );
  schema = await import("@/db/schema");
  push = await import("@/lib/push");
});

beforeEach(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw("DELETE FROM push_subscriptions"));
  await db.execute(sql.raw("UPDATE settings SET vapid_public_key = '', vapid_private_key = '' WHERE id = 1"));
  sendNotification.mockReset();
  sendNotification.mockResolvedValue(undefined);
  generateVAPIDKeys.mockClear();
});

describe("vapid key management", () => {
  it("generates and persists keys on first use", async () => {
    const keys = await push.ensureVapidKeys();
    expect(keys.publicKey).toBe("PUB_KEY_1");
    const { db } = await import("@/db");
    const rows = await db.select().from(schema.settings);
    expect(rows[0].vapidPublicKey).toBe("PUB_KEY_1");
    expect(generateVAPIDKeys).toHaveBeenCalledTimes(1);
  });

  it("reuses stored keys without regenerating", async () => {
    const first = await push.ensureVapidKeys();
    const second = await push.ensureVapidKeys();
    expect(second).toEqual(first);
    expect(generateVAPIDKeys).toHaveBeenCalledTimes(1);
  });
});

describe("sendPushToAll", () => {
  it("sends to every stored subscription and counts successes", async () => {
    const { db } = await import("@/db");
    await db.insert(schema.pushSubscriptions).values([
      { endpoint: "https://push.example/1", p256dh: "k1", auth: "a1" },
      { endpoint: "https://push.example/2", p256dh: "k2", auth: "a2" },
    ]);
    const sent = await push.sendPushToAll("JARVIS", "All systems nominal.");
    expect(sent).toBe(2);
    expect(sendNotification).toHaveBeenCalledTimes(2);
    const payload = JSON.parse(sendNotification.mock.calls[0][1] as string);
    expect(payload).toEqual({ title: "JARVIS", body: "All systems nominal." });
  });

  it("isolates failures: one bad endpoint does not block others", async () => {
    const { db } = await import("@/db");
    await db.insert(schema.pushSubscriptions).values([
      { endpoint: "https://push.example/good", p256dh: "k", auth: "a" },
      { endpoint: "https://push.example/bad", p256dh: "k", auth: "a" },
    ]);
    sendNotification.mockImplementation(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith("bad")) {
        throw Object.assign(new Error("gone"), { statusCode: 410 });
      }
    });
    const sent = await push.sendPushToAll("T", "B");
    expect(sent).toBe(1);
  });

  it("prunes subscriptions the push service reports as gone (410/404)", async () => {
    const { db } = await import("@/db");
    await db.insert(schema.pushSubscriptions).values([
      { endpoint: "https://push.example/dead410", p256dh: "k", auth: "a" },
      { endpoint: "https://push.example/dead404", p256dh: "k", auth: "a" },
      { endpoint: "https://push.example/other-error", p256dh: "k", auth: "a" },
    ]);
    sendNotification.mockImplementation(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith("410")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      if (sub.endpoint.endsWith("404")) throw Object.assign(new Error("missing"), { statusCode: 404 });
      throw Object.assign(new Error("boom"), { statusCode: 500 });
    });
    const sent = await push.sendPushToAll("T", "B");
    expect(sent).toBe(0);
    const remaining = await db.select().from(schema.pushSubscriptions);
    expect(remaining.map((r) => r.endpoint)).toEqual(["https://push.example/other-error"]);
  });

  it("returns 0 and does nothing when no subscriptions exist", async () => {
    expect(await push.sendPushToAll("T", "B")).toBe(0);
    expect(sendNotification).not.toHaveBeenCalled();
  });
});

describe("assertValidPushEndpoint", () => {
  it("accepts a public https endpoint", async () => {
    await expect(push.assertValidPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).resolves.toBeTruthy();
  });

  it("rejects plain http endpoints", async () => {
    await expect(push.assertValidPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).rejects.toThrow(/https/);
  });

  it("rejects internal hosts before anything is stored", async () => {
    await expect(push.assertValidPushEndpoint("https://localhost:9222/endpoint")).rejects.toThrow();
  });
});
