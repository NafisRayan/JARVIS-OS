import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = `CREATE TABLE gmail_tokens (id INTEGER PRIMARY KEY DEFAULT 1, access_token TEXT NOT NULL DEFAULT '', refresh_token TEXT NOT NULL DEFAULT '', expiry TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;

let gmail: typeof import("@/lib/tools/gmail");

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(DDL));
  gmail = await import("@/lib/tools/gmail");
});

describe("gmail oauth config", () => {
  const ORIGINAL = { ...process.env };

  it("builds a redirect URI from APP_URL without trailing slash", () => {
    process.env.APP_URL = "https://jarvis.example.com///";
    expect(gmail.gmailRedirectUri()).toBe("https://jarvis.example.com/api/gmail/callback");
  });

  it("refuses to build a redirect URI without APP_URL", () => {
    delete process.env.APP_URL;
    expect(() => gmail.gmailRedirectUri()).toThrow("APP_URL env var is not set");
  });

  it("auth URL requests gmail, calendar and tasks scopes with consent and state", () => {
    process.env.APP_URL = "https://jarvis.example.com";
    process.env.GOOGLE_CLIENT_ID = "client-id-123";
    process.env.GOOGLE_CLIENT_SECRET = "secret";
    const url = new URL(gmail.gmailAuthUrl("state-abc-123"));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("client_id")).toBe("client-id-123");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("state")).toBe("state-abc-123");
    const scopes = url.searchParams.get("scope")!.split(" ");
    expect(scopes).toContain("https://www.googleapis.com/auth/gmail.readonly");
    expect(scopes).toContain("https://www.googleapis.com/auth/gmail.compose");
    expect(scopes).toContain("https://www.googleapis.com/auth/calendar.readonly");
    expect(scopes).toContain("https://www.googleapis.com/auth/tasks");
    process.env = { ...ORIGINAL };
  });

  it("reports disconnected when no tokens are stored", async () => {
    expect(await gmail.isConnected()).toBe(false);
  });

  it("reports connected once a token row exists", async () => {
    const { db } = await import("@/db");
    await db.insert((await import("@/db/schema")).gmailTokens).values({
      id: 1,
      accessToken: "at",
      refreshToken: "rt",
      updatedAt: new Date(),
    });
    expect(await gmail.isConnected()).toBe(true);
  });
});
