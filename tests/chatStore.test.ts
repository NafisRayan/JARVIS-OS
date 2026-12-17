import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { UIMessage } from "ai";

process.env.DATABASE_URL = "pglite:";

const DDL = `CREATE TABLE messages (id SERIAL PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL, parts JSONB, variant_of INTEGER, selected BOOLEAN NOT NULL DEFAULT TRUE, conversation_id INTEGER, meta JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;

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

  it("keeps only the last 50 client messages (server rows always shown)", async () => {
    const bulk = Array.from({ length: 60 }, (_, i) => uiMessage(i % 2 ? "assistant" : "user", `message ${i}`));
    await chatStore.saveChat(bulk);
    const loaded = await chatStore.loadChat();
    // The 50-slot window counts client-authored rows only; server rows (the
    // legacy row from the earlier test) are always included so reconcile can
    // never evict client rows the user still has.
    expect(loaded).toHaveLength(51);
    expect(loaded[0].id.startsWith("legacy-")).toBe(true);
    expect(loaded[1].parts[0]).toMatchObject({ text: "message 10" });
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

  it("spares rows from other sessions when the save covers one session only", async () => {
    const sessionA = [uiMessage("user", "session A q"), uiMessage("assistant", "session A a")];
    const sessionB = [uiMessage("user", "session B q"), uiMessage("assistant", "session B a")];
    await chatStore.saveChat([...sessionA, ...sessionB]);
    // Client opens B and sends: transcript + claimed ids cover B only.
    await chatStore.saveChat([...sessionB, uiMessage("assistant", "session B a2")], sessionB.map((m) => m.id));
    const loaded = await chatStore.loadChat();
    expect(loaded.some((m) => JSON.stringify(m.parts).includes("session A q"))).toBe(true);
    expect(loaded.some((m) => JSON.stringify(m.parts).includes("session B a2"))).toBe(true);
  });

  it("an empty claimed-id set spares every stored client row (degraded client)", async () => {
    const msgs = [uiMessage("user", "kept despite empty claims"), uiMessage("assistant", "also kept")];
    await chatStore.saveChat(msgs);
    await chatStore.saveChat([uiMessage("user", "fresh start")], []);
    const loaded = await chatStore.loadChat();
    expect(loaded.some((m) => JSON.stringify(m.parts).includes("kept despite empty claims"))).toBe(true);
    expect(loaded.some((m) => JSON.stringify(m.parts).includes("fresh start"))).toBe(true);
  });

  it("ids claimed and dropped are still deleted (edit semantics with claimed scope)", async () => {
    const a = uiMessage("user", "kept");
    const b = uiMessage("assistant", "claimed and dropped");
    await chatStore.saveChat([a, b]);
    await chatStore.saveChat([a], [a.id, b.id]);
    const loaded = await chatStore.loadChat();
    expect(loaded.some((m) => JSON.stringify(m.parts).includes("claimed and dropped"))).toBe(false);
  });
});

describe("chatStore regressions", () => {
  function textOf(m: UIMessage): string {
    return m.parts
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join("");
  }

  it("does not duplicate server rows echoed back as legacy- projections", async () => {
    const { db } = await import("@/db");
    const { messages } = await import("@/db/schema");
    await db.insert(messages).values({ role: "assistant", content: "DEDUPE REPORT ROW", parts: null });
    const loaded = await chatStore.loadChat();
    expect(loaded.some((m) => textOf(m).includes("DEDUPE REPORT ROW"))).toBe(true);
    const rowsBefore = (await db.select().from(messages)).length;

    await chatStore.saveChat(loaded); // client echoes the projection back

    const rowsAfter = await db.select().from(messages);
    expect(rowsAfter).toHaveLength(rowsBefore); // no duplicate row inserted
    // The report still appears exactly once in the transcript.
    const reloaded = await chatStore.loadChat();
    expect(reloaded.filter((m) => textOf(m).includes("DEDUPE REPORT ROW"))).toHaveLength(1);
  });

  it("exposes the clear epoch; undo save after a clear still re-persists", async () => {
    const msgs = [uiMessage("user", "epoch marker ask"), uiMessage("assistant", "epoch marker reply")];
    const before = chatStore.lastClearEpoch();
    await chatStore.saveChat(msgs);
    await chatStore.clearChat();
    // api/chat snapshots lastClearEpoch() per request and skips its stream-end
    // save when this value moved — the DELETE must win over the late save.
    expect(chatStore.lastClearEpoch()).not.toBe(before);
    // The clear-undo PATCH is a fresh request and intentionally re-persists.
    await chatStore.saveChat(msgs);
    const loaded = await chatStore.loadChat();
    expect(loaded.some((m) => textOf(m).includes("epoch marker"))).toBe(true);
  });

  it("a clear that lands mid-save prevents the reconcile write", async () => {
    const msgs = [uiMessage("user", "midflight marker ask"), uiMessage("assistant", "midflight marker reply")];
    const save = chatStore.saveChat(msgs); // transaction begins
    await chatStore.clearChat(); // lands while the save is in flight
    await save;
    const loaded = await chatStore.loadChat();
    expect(loaded.some((m) => textOf(m).includes("midflight marker"))).toBe(false);
  });

  it("server rows never evict client messages from the load window", async () => {
    const { db } = await import("@/db");
    const { messages } = await import("@/db/schema");
    // 60 client rows, then a server report between saves, then one more client
    // row: the load window is computed over client rows only, so the oldest
    // in-window client row survives next to the server row.
    const bulk = Array.from({ length: 60 }, (_, i) => uiMessage("user", `window msg ${i}`));
    await chatStore.saveChat(bulk);
    await db.insert(messages).values({ role: "assistant", content: "WINDOW REPORT ROW", parts: null });
    await chatStore.saveChat([...bulk, uiMessage("user", "window sentinel")]);

    const loaded = await chatStore.loadChat();
    expect(loaded.some((m) => textOf(m).includes("window msg 11"))).toBe(true); // oldest in-window client row
    expect(loaded.some((m) => textOf(m).includes("window sentinel"))).toBe(true);
    expect(loaded.filter((m) => textOf(m).includes("WINDOW REPORT ROW"))).toHaveLength(1);

    // Reconciling with the loaded transcript must not delete in-window rows.
    await chatStore.saveChat(loaded);
    const reloaded = await chatStore.loadChat();
    expect(reloaded.some((m) => textOf(m).includes("window msg 11"))).toBe(true);
    expect(reloaded.some((m) => textOf(m).includes("window sentinel"))).toBe(true);
    expect(reloaded.filter((m) => textOf(m).includes("WINDOW REPORT ROW"))).toHaveLength(1);
  });
});
