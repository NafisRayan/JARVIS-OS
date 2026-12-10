import { beforeAll, describe, expect, it } from "vitest";

// Simulates the Vercel build environment: VERCEL set, DATABASE_URL unset.
// Route modules are evaluated during "collecting page data" — the db module
// must import cleanly there and only surface the actionable error when a
// query is actually executed.
process.env.VERCEL = "1";
delete process.env.DATABASE_URL;

describe("lazy db init on Vercel without DATABASE_URL", () => {
  let db: import("@/db").Database;

  beforeAll(async () => {
    ({ db } = await import("@/db"));
  });

  it("importing the module does not throw", () => {
    expect(db).toBeTruthy();
  });

  it("the actionable error surfaces on first query, not at import", async () => {
    // getDb runs inside the proxy's property trap, so the throw is synchronous —
    // the async wrapper converts it into a rejection to assert on.
    const query = async () => db.execute("select 1");
    await expect(query()).rejects.toThrow(/DATABASE_URL is required on Vercel/);
  });
});
