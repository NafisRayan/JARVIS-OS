import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = `CREATE TABLE messages (id SERIAL PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL, parts JSONB, variant_of INTEGER, selected BOOLEAN NOT NULL DEFAULT TRUE, conversation_id INTEGER, meta JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;

let history: typeof import("@/lib/history");

async function insert(role: string, content: string): Promise<void> {
  const { db } = await import("@/db");
  const { messages } = await import("@/db/schema");
  await db.insert(messages).values({ role: role as "user" | "assistant", content, parts: null });
}

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(DDL));
  history = await import("@/lib/history");
  await insert("user", "What is the weather like in Paris?");
  await insert("assistant", "The weather in PARIS is sunny today.");
  await insert("user", "Remind me about the quarterly report.");
  const long = "x".repeat(500) + " needle";
  await insert("assistant", long);
});

describe("searchHistory", () => {
  it("matches substring case-insensitively", async () => {
    const results = await history.searchHistory("paris");
    expect(results).toHaveLength(2);
    expect(results.every((r) => r.content.toLowerCase().includes("paris"))).toBe(true);
  });

  it("returns newest first", async () => {
    const results = await history.searchHistory("paris");
    expect(results[0].role).toBe("assistant");
    expect(results[0].id).toBeGreaterThan(results[1].id);
  });

  it("truncates content to 300 chars", async () => {
    const results = await history.searchHistory("needle");
    expect(results).toHaveLength(1);
    expect(results[0].content).toHaveLength(300);
    expect(results[0].content).toBe("x".repeat(300));
  });

  it("returns empty array for no match", async () => {
    expect(await history.searchHistory("zebra-unmatched")).toEqual([]);
  });

  it("respects the limit parameter", async () => {
    const results = await history.searchHistory("the", 1);
    expect(results).toHaveLength(1);
  });
});

describe("exportTranscript", () => {
  it("markdown contains header, timestamp, per-message sections in order", async () => {
    const { markdown } = await history.exportTranscript();
    expect(markdown).toContain("# JARVIS conversation export");
    expect(markdown).toMatch(/_Exported \d{4}-\d{2}-\d{2}T/);
    expect(markdown.indexOf("## user")).toBeLessThan(markdown.indexOf("## assistant"));
    expect(markdown.indexOf("What is the weather like in Paris?")).toBeGreaterThan(0);
    expect(markdown.indexOf("Remind me about the quarterly report.")).toBeGreaterThan(
      markdown.indexOf("The weather in PARIS is sunny today."),
    );
    expect(markdown).toContain("---");
    expect(markdown.indexOf("Remind me about the quarterly report.")).toBeLessThan(
      markdown.indexOf("needle"),
    );
  });

  it("json parses to one item per message with role/content/createdAt", async () => {
    const { json } = await history.exportTranscript();
    const parsed: unknown = JSON.parse(json);
    expect(Array.isArray(parsed)).toBe(true);
    const items = parsed as { role: string; content: string; createdAt: string }[];
    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({ role: "user", content: "What is the weather like in Paris?" });
    expect(items.every((i) => !Number.isNaN(Date.parse(i.createdAt)))).toBe(true);
    // Long message is NOT truncated in export.
    expect(items.at(-1)!.content.length).toBeGreaterThan(500);
  });
});
