import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import type { ModelMessage } from "ai";

process.env.DATABASE_URL = "pglite:";
process.env.TELEGRAM_BOT_TOKEN = "test-token";
process.env.TELEGRAM_WEBHOOK_SECRET = "test-secret";
process.env.TELEGRAM_ALLOWED_CHAT_ID = "111,222";

const TELEGRAM_DDL = `
CREATE TABLE IF NOT EXISTS telegram_sessions (
  chat_id TEXT PRIMARY KEY,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

// Captures every agent.generate({ prompt }) call so tests can assert the
// threaded prior turns.
const generateCalls: Array<{ prompt: ModelMessage[] | string }> = [];

vi.mock("@/lib/auth", () => ({
  safeEqual: vi.fn(async (provided: string | null | undefined, expected: string) => provided === expected),
}));

vi.mock("@/lib/jarvis-agent", () => ({
  createJarvisAgent: vi.fn(async () => ({
    generate: vi.fn(async (opts: { prompt: ModelMessage[] | string }) => {
      generateCalls.push(opts);
      return { text: `echo:${JSON.stringify(opts.prompt)}` };
    }),
  })),
}));

const fetchCalls: Array<{ body: string }> = [];
vi.stubGlobal(
  "fetch",
  vi.fn(async (_url: unknown, init?: { body?: string }) => {
    fetchCalls.push({ body: init?.body ?? "" });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }),
);

function webhook(text: string, chatId: number) {
  return new Request("http://localhost:3000/api/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": "test-secret" },
    body: JSON.stringify({ message: { text, chat: { id: chatId } } }),
  });
}

async function savedHistory(chatId: string): Promise<Array<{ role: string; content: string }>> {
  const { db } = await import("@/db");
  const { telegramSessions } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const [session] = await db.select().from(telegramSessions).where(eq(telegramSessions.chatId, chatId));
  return (session?.history as Array<{ role: string; content: string }>) ?? [];
}

let POST: (req: Request) => Promise<Response>;

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(TELEGRAM_DDL));
  ({ POST } = await import("@/app/api/telegram/route"));
});

beforeEach(() => {
  generateCalls.length = 0;
  fetchCalls.length = 0;
});

afterAll(async () => {
  vi.unstubAllGlobals();
});

describe("POST /api/telegram per-chat memory", () => {
  it("threads prior turns into the model call on the second message", async () => {
    const first = await POST(webhook("hello there", 111));
    expect(first.status).toBe(200);
    expect(generateCalls).toHaveLength(1);
    // First message: only the new user turn.
    expect(generateCalls[0].prompt).toEqual([{ role: "user", content: "hello there" }]);

    const second = await POST(webhook("what did I just say?", 111));
    expect(second.status).toBe(200);
    expect(generateCalls).toHaveLength(2);
    const prompt = generateCalls[1].prompt as ModelMessage[];
    expect(prompt).toEqual([
      { role: "user", content: "hello there" },
      { role: "assistant", content: expect.stringContaining("hello there") },
      { role: "user", content: "what did I just say?" },
    ]);
  });

  it("caps persisted history at 12 entries", { timeout: 120_000 }, async () => {
    for (let i = 1; i <= 15; i++) {
      const res = await POST(webhook(`message ${i}`, 222));
      expect(res.status).toBe(200);
    }
    const history = await savedHistory("222");
    expect(history).toHaveLength(12);
    // Oldest entries were dropped; the newest pair survives (15 turns × 2
    // entries = 30, capped to the last 12 → messages 10–15).
    expect(history[0].content).toBe("message 10");
    expect(history[history.length - 1].role).toBe("assistant");
    expect(history[history.length - 2].content).toBe("message 15");
    // The threaded prompt is the saved 12 entries + the new user turn
    // (28 entries saved before turn 15 → last 12 start at message 9).
    const prompt = generateCalls[14].prompt as ModelMessage[];
    expect(prompt).toHaveLength(13);
    expect(prompt[0]).toEqual({ role: "user", content: "message 9" });
    expect(prompt[12]).toEqual({ role: "user", content: "message 15" });
  });

  it("still replies (no 500) when telegram_sessions table is missing", async () => {
    const { db } = await import("@/db");
    await db.execute(sql.raw("DROP TABLE IF EXISTS telegram_sessions;"));
    const res = await POST(webhook("no table", 111));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    // Reply was still generated and sent.
    expect(generateCalls).toHaveLength(1);
    expect(fetchCalls).toHaveLength(1);
    // Recreate the table for any later tests.
    await db.execute(sql.raw(TELEGRAM_DDL));
  });

  it("isolates history between different chat ids", async () => {
    await POST(webhook("chat A question", 111));
    await POST(webhook("chat B question", 222));
    const bPrompt = generateCalls[1].prompt as ModelMessage[];
    // Chat B's second message must not see chat A's turns.
    expect(bPrompt.every((m) => JSON.stringify(m).includes("chat A"))).toBe(false);
    expect(bPrompt[0]).toEqual({ role: "user", content: "chat B question" });
    expect(await savedHistory("111")).toHaveLength(2);
    expect(await savedHistory("222")).toHaveLength(2);
  });
});
