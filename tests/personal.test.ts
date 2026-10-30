import { beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";

process.env.LOCAL_DB_PATH = join(mkdtempSync(tmpdir() + "/jarvis-"), "test.db");

const DDL = [
  `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable INTEGER NOT NULL DEFAULT 0, tool_capable INTEGER NOT NULL DEFAULT 1, tts_voice TEXT NOT NULL DEFAULT 'en-GB-RyanNeural', rss_feeds TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL)`,
  `CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, content TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`,
  `CREATE TABLE todos (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, completed_at INTEGER)`,
  `CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, start_at TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`,
  `CREATE TABLE gmail_tokens (id INTEGER PRIMARY KEY DEFAULT 1, access_token TEXT NOT NULL DEFAULT '', refresh_token TEXT NOT NULL DEFAULT '', expiry INTEGER, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE email_cache (id INTEGER PRIMARY KEY AUTOINCREMENT, gmail_id TEXT NOT NULL UNIQUE, from_addr TEXT NOT NULL, subject TEXT NOT NULL, snippet TEXT NOT NULL DEFAULT '', date TEXT NOT NULL DEFAULT '')`,
];

let personal: typeof import("@/lib/tools/personal");

beforeAll(async () => {
  const { db } = await import("@/db");
  for (const statement of DDL) {
    await db.run(sql.raw(statement));
  }
  personal = await import("@/lib/tools/personal");
});

describe("personal tools", () => {
  it("adds and lists todos", async () => {
    await personal.addTodo("Water the plants");
    await personal.addTodo("Feed the cat");
    const list = JSON.parse(await personal.listTodos()) as {
      open: Array<{ id: number; text: string }>;
    };
    const texts = list.open.map((t) => t.text);
    expect(texts).toContain("Water the plants");
    expect(texts).toContain("Feed the cat");
  });

  it("completes a todo by id", async () => {
    await personal.addTodo("Fix the suit");
    const list = JSON.parse(await personal.listTodos()) as {
      open: Array<{ id: number; text: string }>;
    };
    const todo = list.open.find((t) => t.text === "Fix the suit")!;
    const res = JSON.parse(await personal.completeTodo(todo.id)) as { ok: boolean };
    expect(res.ok).toBe(true);
    const after = JSON.parse(await personal.listTodos()) as {
      open: Array<{ text: string }>;
      done: Array<{ text: string }>;
    };
    expect(after.open.map((t) => t.text)).not.toContain("Fix the suit");
    expect(after.done.map((t) => t.text)).toContain("Fix the suit");
  });

  it("adds and finds notes", async () => {
    await personal.addNote({ title: "Arc reactor", body: "Palladium core replaced" });
    const hits = JSON.parse(await personal.searchNotes("palladium")) as {
      notes: Array<{ title: string }>;
    };
    expect(hits.notes.map((n) => n.title)).toContain("Arc reactor");
    const all = JSON.parse(await personal.searchNotes()) as { count: number };
    expect(all.count).toBeGreaterThan(0);
  });

  it("adds events and rejects bad dates", async () => {
    const ok = JSON.parse(
      await personal.addEvent({ title: "Stark Expo", startAt: "2027-01-15T18:00" }),
    ) as { ok: boolean };
    expect(ok.ok).toBe(true);
    const bad = JSON.parse(
      await personal.addEvent({ title: "Bad date", startAt: "tomorrow evening" }),
    ) as { ok: boolean; error?: string };
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain("ISO 8601");
    const list = JSON.parse(await personal.listEvents()) as {
      upcoming: Array<{ title: string }>;
    };
    expect(list.upcoming.map((e) => e.title)).toContain("Stark Expo");
  });
});
