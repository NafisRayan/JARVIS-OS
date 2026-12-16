import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = [
  `CREATE TABLE todos (id SERIAL PRIMARY KEY, text TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ)`,
  `CREATE TABLE notes (id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE memories (id SERIAL PRIMARY KEY, content TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'agent', persona_id INTEGER, embedding JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE events (id SERIAL PRIMARY KEY, title TEXT NOT NULL, start_at TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

let data: typeof import("@/lib/data");

beforeAll(async () => {
  const { db } = await import("@/db");
  for (const ddl of DDL) await db.execute(sql.raw(ddl));
  data = await import("@/lib/data");
});

beforeEach(async () => {
  const { db } = await import("@/db");
  for (const t of ["todos", "notes", "memories", "events"]) {
    await db.execute(sql.raw(`DELETE FROM ${t}`));
  }
});

describe("data lib (todos)", () => {
  it("adds, completes and lists todos", async () => {
    const t = await data.addTodo("buy milk");
    expect(t.done).toBe(false);
    const done = await data.completeTodo(t.id, true);
    expect(done?.done).toBe(true);
    expect(done?.completedAt).toBeTruthy();
    const undone = await data.completeTodo(t.id, false);
    expect(undone?.done).toBe(false);
    expect(undone?.completedAt).toBeNull();
    expect((await data.listTodos())).toHaveLength(1);
  });

  it("deletes todos and reports missing ids", async () => {
    const t = await data.addTodo("temp");
    expect(await data.deleteTodo(t.id)).toBe(true);
    expect(await data.deleteTodo(t.id)).toBe(false);
    expect(await data.listTodos()).toHaveLength(0);
  });
});

describe("data lib (notes)", () => {
  it("adds, lists newest-first and deletes notes", async () => {
    await data.addNote("first", "a");
    await data.addNote("second", "b");
    const notes = await data.listNotes();
    expect(notes.map((n) => n.title)).toEqual(["second", "first"]);
    expect(notes[0].body).toBe("b");
    expect(await data.deleteNote(notes[0].id)).toBe(true);
    expect(await data.deleteNote(notes[0].id)).toBe(false);
    expect((await data.listNotes()).map((n) => n.title)).toEqual(["first"]);
  });
});

describe("data lib (memories)", () => {
  it("adds, lists and forgets memories with source tracking", async () => {
    await data.addMemory("I prefer tea over coffee");
    await data.addMemory("Runs the Malibu mansion", "agent");
    const memories = await data.listMemories();
    expect(memories).toHaveLength(2);
    expect(memories.map((m) => m.source)).toContain("user");
    expect(memories.map((m) => m.source)).toContain("agent");
    expect(await data.deleteMemory(memories[0].id)).toBe(true);
    expect(await data.listMemories()).toHaveLength(1);
  });
});

describe("data lib (events)", () => {
  it("adds, lists chronologically and deletes events", async () => {
    await data.addEvent("Later event", "2026-12-02T10:00:00Z");
    await data.addEvent("Earlier event", "2026-12-01T10:00:00Z");
    const events = await data.listEvents();
    expect(events.map((e) => e.title)).toEqual(["Earlier event", "Later event"]);
    expect(await data.deleteEvent(events[0].id)).toBe(true);
    expect(await data.listEvents()).toHaveLength(1);
  });

  it("stores event notes", async () => {
    await data.addEvent("Suit check", "2026-12-05T09:00:00Z", "bring toolkit");
    const events = await data.listEvents();
    expect(events[0].notes).toBe("bring toolkit");
  });
});
