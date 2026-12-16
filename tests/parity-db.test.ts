import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const pushed = vi.hoisted(() => ({ calls: [] as Array<{ title: string; opts: unknown }> }));
vi.mock("@/lib/push", () => ({
  sendPushToAll: vi.fn(async (title: string, _body: string, opts: unknown) => {
    pushed.calls.push({ title, opts });
    return 1;
  }),
}));
vi.mock("@/lib/embeddings", async (orig) => ({ ...(await orig<typeof import("@/lib/embeddings")>()), embed: vi.fn(async () => null) }));

type Db = (typeof import("@/db"))["db"];
let db: Db;

beforeAll(async () => {
  db = (await import("@/db")).db;
  const { createTables } = await import("./helpers/ddl");
  await createTables(db as never);
});

describe("projects + personas context (3.1/3.3)", () => {
  it("project prompt + persona prompt + own memory scope resolve", async () => {
    const p = await import("@/lib/projects");
    const persona = await p.createPersona({ name: "Friday", systemPrompt: "Be upbeat.", memoryScope: "own", ttsVoice: "bf_emma" });
    const project = await p.createProject({ name: "House", systemPrompt: "Budgets in BDT.", personaId: persona.id });
    const ctx = await p.getConversationContext(project.id, null);
    expect(ctx.systemPrompt).toContain("Budgets in BDT.");
    expect(ctx.systemPrompt).toContain('persona "Friday"');
    expect(ctx.memoryPersonaId).toBe(persona.id);
    expect(ctx.ttsVoice).toBe("bf_emma");
    const none = await p.getConversationContext(null, null);
    expect(none).toMatchObject({ projectId: null, personaId: null, systemPrompt: "", memoryPersonaId: null });
  });

  it("own-scope memories are isolated from shared memory", async () => {
    const mem = await import("@/lib/tools/memory");
    await mem.rememberMemory("shared fact alpha", "user", null);
    await mem.rememberMemory("private fact beta", "user", 4242);
    expect((await mem.searchMemories("fact", null)).map((m) => m.content)).toEqual(["shared fact alpha"]);
    expect((await mem.searchMemories("fact", 4242)).map((m) => m.content)).toEqual(["private fact beta"]);
  });

  it("deleting a persona falls back to JARVIS on its projects", async () => {
    const p = await import("@/lib/projects");
    const persona = await p.createPersona({ name: "Temp" });
    const project = await p.createProject({ name: "P2", personaId: persona.id });
    await p.deletePersona(persona.id);
    const ctx = await p.getConversationContext(project.id, null);
    expect(ctx.personaId).toBeNull();
  });

  it("search_documents scope: project docs + global, never other projects", async () => {
    const docs = await import("@/lib/tools/documents");
    await docs.ingestDocument({ name: "global.md", text: "zebra global note" });
    await docs.ingestDocument({ name: "p1.md", text: "zebra project one", projectId: 1 });
    await docs.ingestDocument({ name: "p2.md", text: "zebra project two", projectId: 2 });
    const inP1 = (await docs.searchDocuments("zebra", 10, 1)).map((r) => r.documentName).sort();
    expect(inP1).toEqual(["global.md", "p1.md"]);
    const global = (await docs.searchDocuments("zebra", 10, null)).map((r) => r.documentName);
    expect(global).toEqual(["global.md"]);
  });
});

describe("device pairing (7.1)", () => {
  beforeEach(async () => (await import("@/lib/devices"))._resetPairAttempts());

  it("codes are single use and expire", async () => {
    const d = await import("@/lib/devices");
    const { code } = await d.createPairCode();
    const first = await d.redeemPairCode(code, { ua: "Android" });
    expect(first?.token).toMatch(/^d1\.\d+\./);
    expect(await d.redeemPairCode(code, {})).toBeNull();
    const old = await d.createPairCode(Date.now() - 10 * 60_000);
    expect(await d.redeemPairCode(old.code, {})).toBeNull();
  });

  it("a revoked device's token stops validating immediately", async () => {
    const d = await import("@/lib/devices");
    const { isValidSession } = await import("@/lib/auth");
    const { code } = await d.createPairCode();
    const r = (await d.redeemPairCode(code, { name: "Pixel" }))!;
    expect(await isValidSession(r.token)).toBe(true);
    expect(await isValidSession(r.token.slice(0, -2) + "xx")).toBe(false);
    await d.revokeDevice(r.deviceId);
    expect(await isValidSession(r.token)).toBe(false);
  });

  it("rate limits pairing attempts", async () => {
    const d = await import("@/lib/devices");
    const results = Array.from({ length: 12 }, () => d.allowPairAttempt("1.2.3.4"));
    expect(results.filter(Boolean)).toHaveLength(10);
  });
});

describe("device inbox (7.2)", () => {
  it("caps blobs, expires items, newest first, pushes to others only", async () => {
    const inbox = await import("@/lib/inbox");
    await expect(inbox.addInboxItem({ kind: "file", name: "big", blob: Buffer.alloc(inbox.INBOX_MAX_BLOB + 1) })).rejects.toThrow(/too large/);
    await inbox.addInboxItem({ kind: "text", content: "first", fromDeviceId: 7, fromDeviceName: "Phone" });
    await inbox.addInboxItem({ kind: "url", content: "https://example.com", fromDeviceId: 7 });
    const items = await inbox.readInbox(10);
    expect(items[0].content).toBe("https://example.com");
    expect(pushed.calls.at(-1)?.opts).toMatchObject({ excludeDeviceId: 7 });
    await inbox.purgeExpired(Date.now() + inbox.INBOX_TTL_MS + 1000);
    expect(await inbox.readInbox(10)).toHaveLength(0);
    expect(inbox.classifyText("https://x.y/z")).toBe("url");
  });
});

describe("login lockout (8.1)", () => {
  it("locks after 5 failures with doubling duration", async () => {
    const g = await import("@/lib/auth-guard");
    const now = Date.now();
    for (let i = 0; i < 4; i++) expect(await g.recordFailure(now)).toBe(0);
    expect(await g.recordFailure(now)).toBe(60);
    expect(await g.lockedFor(now + 1000)).toBeGreaterThan(0);
    expect(await g.lockedFor(now + 61_000)).toBe(0);
    expect(g.lockDuration(2)).toBe(120_000);
    expect(g.lockDuration(99)).toBe(g.MAX_LOCK_MS);
    await g.recordSuccess();
    expect(await g.lockedFor(now)).toBe(0);
  });
});

describe("passkey challenges (8.2)", () => {
  it("are single use and expire", async () => {
    const { db: d } = await import("@/db");
    const { authChallenges } = await import("@/db/schema");
    const w = await import("@/lib/webauthn");
    await d.insert(authChallenges).values({ challenge: "abc", expiresAt: new Date(Date.now() + 60_000) });
    expect(await w.consumeChallenge("abc")).toBe(true);
    expect(await w.consumeChallenge("abc")).toBe(false);
    await d.insert(authChallenges).values({ challenge: "old", expiresAt: new Date(Date.now() - 1) });
    expect(await w.consumeChallenge("old")).toBe(false);
  });
});

describe("storage cleanup (8.4)", () => {
  it("reports unreferenced media, deletes only orphaned chunks", async () => {
    const { generatedImages, messages, documentChunks } = await import("@/db/schema");
    const old = new Date(Date.now() - 40 * 86_400_000);
    const [a] = await db.insert(generatedImages).values({ prompt: "a", mode: "programmatic", mime: "image/svg+xml", data: "<svg/>", createdAt: old }).returning();
    const [b] = await db.insert(generatedImages).values({ prompt: "b", mode: "programmatic", mime: "image/svg+xml", data: "<svg/>", createdAt: old }).returning();
    await db.insert(messages).values({ role: "assistant", content: `![x](/api/images/${a.id})`, parts: { id: "m1", role: "assistant", parts: [] } });
    await db.execute(sql`INSERT INTO document_chunks (document_id, content, created_at) VALUES (999999, 'orphan', now())`);
    const s = await import("@/lib/storage-stats");
    const o = await s.findOrphans();
    expect(o.images).toContain(b.id);
    expect(o.images).not.toContain(a.id);
    expect(o.chunks.length).toBeGreaterThan(0);
    await s.cleanupOrphans();
    const left = await db.select().from(generatedImages);
    // gallery media is reported as unreferenced but never deleted (final review I6)
    expect(left.map((r) => r.id)).toEqual(expect.arrayContaining([a.id, b.id]));
    expect((await db.select().from(documentChunks)).some((c) => c.content === "orphan")).toBe(false);
  });
});

describe("films (5.2)", () => {
  it("isolates scene failures", async () => {
    const f = await import("@/lib/film");
    const film = await f.createFilm("idea", [
      { prompt: "scene one is long enough", durationSec: 4 },
      { prompt: "scene two is long enough", durationSec: 4 },
    ]);
    const gen = vi.fn(async (prompt: string) => {
      if (prompt.includes("two")) throw new Error("provider failed");
      return { id: 77, prompt, model: "m", seconds: "4", mime: "video/mp4", url: "/api/videos/77" };
    });
    const out = await f.renderFilm(film.id, gen as never);
    expect(out?.status).toBe("partial");
    expect(out?.scenes[0].videoId).toBe(77);
    expect(out?.scenes[1].error).toMatch(/provider failed/);
  });
});

describe("setup checklist (8.5)", () => {
  it("shows the wizard only when no provider is usable; picks map to settings", async () => {
    const s = await import("@/lib/setup");
    const state = await s.getSetupState();
    expect(state.showWizard).toBe(true);
    expect(state.checklist.find((c) => c.id === "provider")?.done).toBe(false);
    expect(s.settingsForPicks(["code", "images", "bogus"])).toMatchObject({
      featurePicks: ["code", "images"],
      codeExecution: true,
      imageSafety: true,
    });
    const { createProvider, setActiveProvider } = await import("@/lib/providers");
    const p = await createProvider({ name: "OR", kind: "openrouter", apiKey: "sk-test-123", model: "m" });
    await setActiveProvider(p.id);
    expect((await s.getSetupState()).showWizard).toBe(false);
  });

  it("stores provider keys encrypted at rest", async () => {
    const { providers } = await import("@/db/schema");
    const rows = await db.select().from(providers);
    expect(rows.every((r) => !r.apiKey || r.apiKey.startsWith("v1:"))).toBe(true);
    const { listProviders } = await import("@/lib/providers");
    expect((await listProviders()).find((p) => p.name === "OR")?.apiKey).toBe("sk-test-123");
  });
});
