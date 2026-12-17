import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import type * as modelsRoute from "@/app/api/models/route";

vi.mock("@/lib/route-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/route-auth")>()),
  requireSession: vi.fn(async () => true),
  requireOwner: vi.fn(async () => true),
}));
// Must run before the type-only imports pull the module graph (their runtime
// load happens in beforeAll): @/db reads DATABASE_URL when it first loads.
process.env.DATABASE_URL = "pglite:";

// GET calls connection() (cacheComponents); there is no request scope here.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));

const DDL = `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT '', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`;

// /api/models fetches a user-configured baseUrl — these tests pin the SSRF
// guard: internal hosts are rejected before any fetch fires.
// The route (and @/db behind it) loads only in beforeAll — DATABASE_URL must be
// set before the module graph loads.
let route: typeof modelsRoute;

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(DDL));
  const { settings } = await import("@/db/schema");
  await db.insert(settings).values({ id: 1, baseUrl: "https://93.184.216.34/v1", apiKey: "sk" }); // public IP literal — no DNS in the test
  route = await import("@/app/api/models/route");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("/api/models SSRF guard", () => {
  it("GET lists models through the guard for a public baseUrl", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "m-1" }, { id: "m-2" }] }), { status: 200 })),
    );
    const res = await route.GET();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ models: ["m-1", "m-2"] });
  });

  it("GET rejects an internal baseUrl saved in settings before fetching", async () => {
    const { db } = await import("@/db");
    const { settings } = await import("@/db/schema");
    await db.update(settings).set({ baseUrl: "http://127.0.0.1:9/v1" }).where(eq(settings.id, 1));

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await route.GET();
    expect(res.status).toBe(502);
    // The guard's rejection is surfaced verbatim so a bad Settings base URL is diagnosable.
    await expect(res.json()).resolves.toMatchObject({ error: expect.stringMatching(/internal host/) });
    expect(fetchMock).not.toHaveBeenCalled();

    await db.update(settings).set({ baseUrl: "https://93.184.216.34/v1" }).where(eq(settings.id, 1));
  });

  it("POST rejects an internal baseUrl from the request body before fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const req = new Request("http://localhost:3000/api/models", {
      method: "POST",
      body: JSON.stringify({ baseUrl: "http://169.254.169.254/v1", apiKey: "sk-typed" }),
    });
    const res = await route.POST(req);
    expect(res.status).toBe(502);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("POST never sends the stored key to a base URL other than the saved one", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [{ id: "m" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const post = (body: unknown) =>
      route.POST(new Request("http://localhost:3000/api/models", { method: "POST", body: JSON.stringify(body) }));

    // Different host, blank key: refused before any fetch — the saved "sk" stays home.
    const other = await post({ baseUrl: "https://93.184.216.35/v1" });
    expect(other.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();

    // Same host (trailing slash aside): the stored key is reused.
    const same = await post({ baseUrl: "https://93.184.216.34/v1/" });
    expect(same.status).toBe(200);
    const init = (fetchMock.mock.calls[0] as unknown as [unknown, RequestInit])[1];
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer sk");
  });
});
