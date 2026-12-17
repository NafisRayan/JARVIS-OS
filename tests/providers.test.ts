import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import type { UIMessage } from "ai";

vi.mock("@/lib/route-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/route-auth")>()),
  requireSession: vi.fn(async () => true),
  requireOwner: vi.fn(async () => true),
}));
process.env.DATABASE_URL = "pglite:";

const DDL = [
  `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE providers (id SERIAL PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'other', base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, reasoning_capable BOOLEAN NOT NULL DEFAULT FALSE, context_window INTEGER NOT NULL DEFAULT 8192, params JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

// GET routes call connection() (cacheComponents); there is no request scope here.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));

// Capture the baseURL each chat model is built with — no network involved.
const clientConfigs = vi.hoisted(() => [] as Array<{ baseURL: string; apiKey?: string }>);
vi.mock("@ai-sdk/openai-compatible", () => ({
  createOpenAICompatible: vi.fn((cfg: { baseURL: string; apiKey?: string }) => {
    clientConfigs.push(cfg);
    return { chatModel: (id: string) => ({ fake: "model", id, baseURL: cfg.baseURL }) };
  }),
}));

vi.mock("@/lib/chat-tools", () => ({
  createJarvisTools: vi.fn(async () => ({ web_search: { isDummy: true } })),
  createJarvisToolsWithMeta: vi.fn(async () => ({ tools: { web_search: { isDummy: true } }, gated: new Set<string>(), closeMcp: async () => {} })),
}));

// The chat route: keep the real buildTools/stripImageParts, but capture what
// would be streamed instead of running a model.
const streamed = vi.hoisted(() => ({ messages: null as UIMessage[] | null, provider: null as unknown }));
vi.mock("@/lib/jarvis-agent", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/jarvis-agent")>();
  return {
    ...real,
    createJarvisAgent: vi.fn(async (_text: string, _mode: string, provider: unknown) => {
      streamed.provider = provider;
      return { id: "jarvis" };
    }),
    streamJarvisReply: vi.fn(async (_agent: unknown, messages: UIMessage[]) => {
      streamed.messages = messages;
      return { toUIMessageStreamResponse: () => new Response("ok") };
    }),
  };
});

let providers: typeof import("@/lib/providers");
let settings: typeof import("@/lib/settings");

beforeAll(async () => {
  const { db } = await import("@/db");
  for (const ddl of DDL) await db.execute(sql.raw(ddl));
  providers = await import("@/lib/providers");
  settings = await import("@/lib/settings");
});

beforeEach(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(`DELETE FROM providers`));
  await db.execute(sql.raw(`DELETE FROM settings`));
  clientConfigs.length = 0;
  streamed.messages = null;
  streamed.provider = null;
});

afterEach(() => {
  vi.clearAllMocks();
});

const base = {
  kind: "other" as const,
  apiKey: "sk-profile",
  model: "m-1",
  toolCapable: true,
  visionCapable: true,
};

describe("provider profiles", () => {
  it("falls back to legacy settings when table empty", async () => {
    await settings.updateSettings({
      baseUrl: "https://legacy.example/v1",
      apiKey: "sk-legacy",
      model: "legacy-model",
      visionCapable: true,
      toolCapable: false,
      embeddingsModel: "emb-legacy",
    });
    const p = await providers.getActiveProvider();
    expect(p).toMatchObject({
      id: null,
      baseUrl: "https://legacy.example/v1",
      apiKey: "sk-legacy",
      model: "legacy-model",
      visionCapable: true,
      toolCapable: false,
      embeddingsModel: "emb-legacy",
      contextWindow: 8192,
    });
  });

  it("setActiveProvider changes baseUrl used by getChatModel", async () => {
    const a = await providers.createProvider({ ...base, name: "A", baseUrl: "https://a.example/v1" });
    const b = await providers.createProvider({ ...base, name: "B", baseUrl: "https://b.example/v1/" });
    const { getChatModel } = await import("@/lib/ai");

    // No explicit pick yet: the first profile is active.
    await getChatModel();
    expect(clientConfigs.at(-1)?.baseURL).toBe("https://a.example/v1");

    await providers.setActiveProvider(b.id);
    await getChatModel();
    // Trailing slash normalized on save.
    expect(clientConfigs.at(-1)?.baseURL).toBe("https://b.example/v1");

    await providers.setActiveProvider(a.id);
    await getChatModel();
    expect(clientConfigs.at(-1)?.baseURL).toBe("https://a.example/v1");

    await expect(providers.setActiveProvider(9999)).rejects.toThrow(/not found/);
  });

  it("deleting the active profile falls back to the first remaining one", async () => {
    const a = await providers.createProvider({ ...base, name: "A", baseUrl: "https://a.example/v1" });
    const b = await providers.createProvider({ ...base, name: "B", baseUrl: "https://b.example/v1" });
    await providers.setActiveProvider(b.id);
    expect(await providers.deleteProvider(b.id)).toBe(true);
    expect((await providers.getActiveProvider()).id).toBe(a.id);
    expect((await settings.getSettings()).activeProviderId).toBeNull();
  });

  it("a blank apiKey on update keeps the stored key; kind preset fills a blank baseUrl", async () => {
    const p = await providers.createProvider({ name: "Groq", kind: "groq", apiKey: "gsk-1", model: "llama" });
    expect(p.baseUrl).toBe("https://api.groq.com/openai/v1");
    const updated = await providers.updateProvider(p.id, { apiKey: "", model: "llama-2" });
    expect(updated).toMatchObject({ apiKey: "gsk-1", model: "llama-2" });
  });

  it("toolCapable=false → buildTools returns {}", async () => {
    const { buildTools } = await import("@/lib/jarvis-agent");
    const { createJarvisTools } = await import("@/lib/chat-tools");
    const p = await providers.createProvider({ ...base, name: "NoTools", baseUrl: "https://x.example/v1", toolCapable: false });
    expect(await buildTools(p)).toEqual({});
    expect(createJarvisTools).not.toHaveBeenCalled();

    await providers.updateProvider(p.id, { toolCapable: true });
    expect(Object.keys(await buildTools(await providers.getActiveProvider()))).toEqual(["web_search"]);
  });

  it("visionCapable=false → image parts stripped with note", async () => {
    const vision = await providers.createProvider({ ...base, name: "Vision", baseUrl: "https://v.example/v1" });
    const blind = await providers.createProvider({
      ...base,
      name: "Blind",
      baseUrl: "https://b.example/v1",
      visionCapable: false,
      toolCapable: false,
    });
    const route = await import("@/app/api/chat/route");
    const img = { type: "file", mediaType: "image/png", url: "data:image/png;base64,AAAA" };
    const body = {
      messages: [
        { id: "u1", role: "user", parts: [img] },
        { id: "a1", role: "assistant", parts: [{ type: "text", text: "A cat." }] },
        { id: "u2", role: "user", parts: [{ type: "text", text: "and now?" }] },
      ],
    };
    const post = () =>
      route.POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify(body) }));

    // Vision profile active: the image goes to the model untouched.
    await providers.setActiveProvider(vision.id);
    expect((await post()).status).toBe(200);
    expect(streamed.messages?.[0].parts).toEqual([img]);

    // Switched mid-conversation to a profile without vision or tools: the
    // request still succeeds, the image becomes a visible note, and the agent
    // is built for the blind profile (no tools).
    await providers.setActiveProvider(blind.id);
    expect((await post()).status).toBe(200);
    expect(streamed.messages?.[0].parts).toEqual([
      { type: "text", text: "[image attachment omitted — this model cannot see images]" },
    ]);
    expect(streamed.provider).toMatchObject({ id: blind.id, visionCapable: false, toolCapable: false });
  });

  it("GET /api/providers masks apiKey", async () => {
    const a = await providers.createProvider({ ...base, name: "A", baseUrl: "https://a.example/v1", apiKey: "sk-secret-a" });
    await providers.createProvider({ ...base, name: "B", baseUrl: "https://b.example/v1", apiKey: "" });
    const route = await import("@/app/api/providers/route");
    const res = await route.GET();
    const text = await res.text();
    expect(text).not.toContain("sk-secret-a");
    const json = JSON.parse(text) as {
      providers: Array<{ id: number; apiKey: string; apiKeySet: boolean; active: boolean }>;
      activeId: number;
    };
    expect(json.activeId).toBe(a.id);
    expect(json.providers.map((p) => [p.apiKey, p.apiKeySet, p.active])).toEqual([
      ["", true, true],
      ["", false, false],
    ]);
  });

  it("rejects a base URL that is not http(s), in the store and as a 400 from the route", async () => {
    await expect(providers.createProvider({ ...base, name: "Bad", baseUrl: "ftp://x.example" })).rejects.toThrow(/http/);
    await expect(providers.createProvider({ ...base, name: "Bad", baseUrl: "not a url" })).rejects.toThrow(/valid/);
    await expect(providers.createProvider({ ...base, name: "Blank" })).rejects.toThrow(/required/); // kind other has no preset
    const ok = await providers.createProvider({ ...base, name: "Ok", baseUrl: "https://ok.example/v1" });
    await expect(providers.updateProvider(ok.id, { baseUrl: "javascript:alert(1)" })).rejects.toThrow(/http/);

    const route = await import("@/app/api/providers/route");
    const post = (b: unknown) =>
      route.POST(new Request("http://localhost/api/providers", { method: "POST", body: JSON.stringify(b) }));
    const bad = await post({ name: "Bad", kind: "other", baseUrl: "file:///etc/passwd" });
    expect(bad.status).toBe(400);
    await expect(bad.json()).resolves.toMatchObject({ error: expect.stringMatching(/http/) });
    // zod issues come back so the form can show them
    const tiny = await post({ name: "Tiny", kind: "openai", contextWindow: 5 });
    expect(tiny.status).toBe(400);
    await expect(tiny.json()).resolves.toMatchObject({ issues: [expect.objectContaining({ path: ["contextWindow"] })] });
  });

  it("GET /api/providers reports the resolved active provider, legacy included", async () => {
    await settings.updateSettings({ baseUrl: "https://legacy.example/v1", apiKey: "k", model: "legacy-m" });
    const route = await import("@/app/api/providers/route");
    await expect((await route.GET()).json()).resolves.toMatchObject({
      activeId: null,
      active: { id: null, model: "legacy-m", visionCapable: false },
    });
    const p = await providers.createProvider({ ...base, name: "A", baseUrl: "https://a.example/v1", model: "a-m" });
    await expect((await route.GET()).json()).resolves.toMatchObject({
      active: { id: p.id, model: "a-m", visionCapable: true },
    });
  });

  it("keyless (Ollama) profiles send no Authorization header to /embeddings", async () => {
    await providers.createProvider({
      ...base,
      name: "Ollama",
      kind: "ollama",
      apiKey: "",
      baseUrl: "http://93.184.216.34:11434/v1", // public IP literal — passes the SSRF guard without DNS
      embeddingsModel: "nomic-embed-text",
    });
    const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>(async () =>
      new Response(JSON.stringify({ data: [{ index: 0, embedding: [1, 0] }] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const { embed } = await import("@/lib/embeddings");
      await expect(embed(["hi"])).resolves.toEqual([[1, 0]]);
      const init = fetchMock.mock.calls[0][1] as RequestInit;
      expect(new Headers(init.headers).has("authorization")).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
