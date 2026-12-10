import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { UIMessage } from "ai";

process.env.DATABASE_URL = "pglite:";

const DDL = `CREATE TABLE messages (id SERIAL PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL, parts JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;

let chatStore: typeof import("@/lib/chatStore");

function uiMessage(role: "user" | "assistant", text: string): UIMessage {
  return { id: `${role}-${text.slice(0, 8)}-${Math.random()}`, role, parts: [{ type: "text", text }] };
}

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(DDL));
  chatStore = await import("@/lib/chatStore");
});

describe("chat store", () => {
  it("saves and reloads AI SDK messages verbatim", async () => {
    const messages = [uiMessage("user", "What is on my todo list?"), uiMessage("assistant", "No pending tasks, sir.")];
    await chatStore.saveChat(messages);
    const loaded = await chatStore.loadChat();
    expect(loaded).toHaveLength(2);
    expect(loaded[0].role).toBe("user");
    const text = loaded[0].parts.filter((p) => p.type === "text");
    expect(text[0]).toMatchObject({ text: "What is on my todo list?" });
    expect(loaded[1].role).toBe("assistant");
  });

  it("replaces history instead of appending", async () => {
    await chatStore.saveChat([uiMessage("user", "fresh conversation")]);
    const loaded = await chatStore.loadChat();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].parts[0]).toMatchObject({ text: "fresh conversation" });
  });

  it("converts legacy plain-text rows on load", async () => {
    const { db } = await import("@/db");
    await db.insert((await import("@/db/schema")).messages).values({
      role: "assistant",
      content: "Legacy row without parts JSON.",
      parts: null,
    });
    const loaded = await chatStore.loadChat();
    const last = loaded.at(-1)!;
    expect(last.id).toMatch(/^legacy-/);
    expect(last.parts[0]).toMatchObject({ text: "Legacy row without parts JSON." });
  });

  it("keeps only the last 50 messages", async () => {
    const bulk = Array.from({ length: 60 }, (_, i) => uiMessage(i % 2 ? "assistant" : "user", `message ${i}`));
    await chatStore.saveChat(bulk);
    const loaded = await chatStore.loadChat();
    expect(loaded).toHaveLength(50);
    expect(loaded[0].parts[0]).toMatchObject({ text: "message 10" });
    expect(loaded.at(-1)!.parts[0]).toMatchObject({ text: "message 59" });
  });

  it("skips non-chat roles like tool/system messages", async () => {
    const odd = { id: "x", role: "tool", parts: [] } as unknown as UIMessage;
    await chatStore.saveChat([uiMessage("user", "kept"), odd]);
    const loaded = await chatStore.loadChat();
    expect(loaded.every((m) => m.role === "user" || m.role === "assistant")).toBe(true);
  });
});

describe("reconcile (server rows survive client saves)", () => {
  it("preserves server-written rows (parts: null) across client saves", async () => {
    const { db } = await import("@/db");
    const { messages } = await import("@/db/schema");
    await db.insert(messages).values({ role: "assistant", content: "SCHEDULED REPORT ROW", parts: null });
    await chatStore.saveChat([uiMessage("user", "hello again")]);
    const loaded = await chatStore.loadChat();
    const texts = loaded.map((m) => (m.parts.filter((p) => p.type === "text") as Array<{ text: string }>).map((p) => p.text).join(""));
    expect(texts.some((t) => t.includes("SCHEDULED REPORT ROW"))).toBe(true);
    expect(texts.some((t) => t.includes("hello again"))).toBe(true);
  });

  it("clear (empty save) removes client rows but keeps server rows", async () => {
    await chatStore.saveChat([]);
    const loaded = await chatStore.loadChat();
    const texts = loaded.map((m) => (m.parts.filter((p) => p.type === "text") as Array<{ text: string }>).map((p) => p.text).join(""));
    expect(texts.every((t) => !t.startsWith("user-") && !t.includes("hello again"))).toBe(true);
    expect(texts.some((t) => t.includes("SCHEDULED REPORT ROW"))).toBe(true);
  });

  it("undo re-saves the same message objects and the rows come back", async () => {
    const msgs = [uiMessage("user", "restored transcript")];
    await chatStore.saveChat(msgs);
    await chatStore.saveChat([]); // clear
    const gone = await chatStore.loadChat();
    expect(gone.some((m) => JSON.stringify(m.parts).includes("restored transcript"))).toBe(false);
    await chatStore.saveChat(msgs); // undo
    const loaded = await chatStore.loadChat();
    expect(loaded.some((m) => JSON.stringify(m.parts).includes("restored transcript"))).toBe(true);
  });

  it("ids the client dropped are deleted (edit / regenerate)", async () => {
    const a = uiMessage("user", "kept message");
    const b = uiMessage("assistant", "dropped message");
    await chatStore.saveChat([a, b]);
    await chatStore.saveChat([a]);
    const loaded = await chatStore.loadChat();
    expect(loaded.some((m) => JSON.stringify(m.parts).includes("dropped message"))).toBe(false);
  });
});
