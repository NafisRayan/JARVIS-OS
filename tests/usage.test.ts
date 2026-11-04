import type * as UsageModule from "@/lib/usage";
import type * as SchemaModule from "@/db/schema";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

let usage: typeof UsageModule;
let schema: typeof SchemaModule;

beforeAll(async () => {
  usage = await import("@/lib/usage");
  schema = await import("@/db/schema");
});

beforeEach(async () => {
  const { db } = await import("@/db");
  // Fresh table per test; used both with and without DDL to prove never-throw.
  await db.execute(sql.raw("DROP TABLE IF EXISTS usage_log")).catch(() => {});
});

describe("usage logging", () => {
  it("persists an entry with defaults for missing fields", async () => {
    const { db } = await import("@/db");
    await db.execute(
      sql.raw(`CREATE TABLE usage_log (id SERIAL PRIMARY KEY, route TEXT NOT NULL, model TEXT NOT NULL DEFAULT '', prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0, duration_ms INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`),
    );
    await usage.logUsage({ route: "chat", model: "mock-1", promptTokens: 10, completionTokens: 5, durationMs: 42 });
    const rows = await db.select().from(schema.usageLog);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ route: "chat", model: "mock-1", promptTokens: 10, completionTokens: 5, durationMs: 42 });
    await usage.logUsage({ route: "task:Morning digest" });
    const rows2 = await db.select().from(schema.usageLog);
    expect(rows2).toHaveLength(2);
    expect(rows2[1]).toMatchObject({ route: "task:Morning digest", model: "", promptTokens: 0, completionTokens: 0, durationMs: 0 });
  });

  it("never throws when the table is missing", async () => {
    await expect(usage.logUsage({ route: "chat" })).resolves.toBeUndefined();
  });
});
