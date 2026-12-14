import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

// Stub for the Gmail REST endpoint — google.gmail() in the module under test
// returns this, so no network call ever happens.
const { gmailStub } = vi.hoisted(() => ({
  gmailStub: {
    users: {
      messages: {
        list: vi.fn(),
        get: vi.fn(),
      },
    },
  },
}));

// Keep the real googleapis (OAuth2 client etc.) and only replace google.gmail().
vi.mock("googleapis", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    google: { ...(actual.google as object), gmail: () => gmailStub },
  };
});

// Deterministic vectors so ingestDocument is fully local (no provider call).
vi.mock("@/lib/embeddings", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    embed: vi.fn(async (texts: string[]) => texts.map((t, i) => [(t.length % 50) / 50, i, 1])),
  };
});

const DDL = [
  `CREATE TABLE gmail_tokens (id INTEGER PRIMARY KEY DEFAULT 1, access_token TEXT NOT NULL DEFAULT '', refresh_token TEXT NOT NULL DEFAULT '', expiry TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  // Same column definitions as tests/documents.test.ts.
  `CREATE TABLE documents (id SERIAL PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL DEFAULT 'text/plain', size INTEGER NOT NULL DEFAULT 0, project_id INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE document_chunks (id SERIAL PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, content TEXT NOT NULL, embedding JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

let gmail: typeof import("@/lib/tools/gmail");

beforeAll(async () => {
  const { db } = await import("@/db");
  for (const statement of DDL) {
    await db.execute(sql.raw(statement));
  }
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

describe("syncEmailHistory", () => {
  /** A full-format Gmail message fixture with plain + HTML parts. */
  function fullMessage(id: string) {
    return {
      id,
      snippet: `snippet ${id}`,
      payload: {
        mimeType: "multipart/alternative",
        headers: [
          { name: "From", value: "Ada <ada@example.com>" },
          { name: "Subject", value: `Quarterly report ${id}` },
          { name: "Date", value: "Wed, 9 Dec 2026 10:00:00 +0000" },
        ],
        parts: [
          {
            mimeType: "text/plain",
            body: { data: Buffer.from(`Hello from ${id}`, "utf8").toString("base64url") },
          },
          {
            mimeType: "text/html",
            body: { data: Buffer.from(`<p>html ${id}</p>`, "utf8").toString("base64url") },
          },
        ],
      },
    };
  }

  beforeAll(async () => {
    // oauth2Client() needs credentials and APP_URL for the redirect URI.
    process.env.GOOGLE_CLIENT_ID = "cid";
    process.env.GOOGLE_CLIENT_SECRET = "secret";
    process.env.APP_URL = "https://jarvis.test";
    const { db } = await import("@/db");
    const { gmailTokens } = await import("@/db/schema");
    await db
      .insert(gmailTokens)
      .values({ id: 1, accessToken: "at", refreshToken: "rt", updatedAt: new Date() })
      .onConflictDoNothing();
  });

  beforeEach(async () => {
    const { db } = await import("@/db");
    const { documents } = await import("@/db/schema");
    await db.delete(documents); // document_chunks cascade
    gmailStub.users.messages.list.mockReset();
    gmailStub.users.messages.get.mockReset();
  });

  it("indexes new messages as header-prefixed gmail-<id> documents", async () => {
    gmailStub.users.messages.list.mockResolvedValue({
      data: { messages: [{ id: "m1" }, { id: "m2" }] },
    });
    gmailStub.users.messages.get.mockImplementation(async ({ id }: { id: string }) => ({
      data: fullMessage(id),
    }));

    const result = await gmail.syncEmailHistory();
    expect(result).toEqual({ indexed: 2, skipped: 0 });

    const { db } = await import("@/db");
    const { documents, documentChunks } = await import("@/db/schema");
    const docs = await db
      .select()
      .from(documents)
      .where(inArray(documents.name, ["gmail-m1", "gmail-m2"]));
    expect(docs.map((d) => d.name).sort()).toEqual(["gmail-m1", "gmail-m2"]);
    expect(docs.every((d) => d.mime === "message/rfc822")).toBe(true);

    const m1 = docs.find((d) => d.name === "gmail-m1")!;
    const chunks = await db.select().from(documentChunks).where(eq(documentChunks.documentId, m1.id));
    // chunkText collapses whitespace, so the newlines between headers become
    // spaces in the stored chunk — headers and body still search together.
    expect(chunks[0]!.content).toBe(
      "From: Ada <ada@example.com> Subject: Quarterly report m1 Date: Wed, 9 Dec 2026 10:00:00 +0000 Hello from m1",
    );
  });

  it("skips already-indexed messages without re-fetching them", async () => {
    gmailStub.users.messages.list.mockResolvedValue({
      data: { messages: [{ id: "m1" }, { id: "m2" }] },
    });
    gmailStub.users.messages.get.mockImplementation(async ({ id }: { id: string }) => ({
      data: fullMessage(id),
    }));

    await gmail.syncEmailHistory();
    expect(gmailStub.users.messages.get).toHaveBeenCalledTimes(2);

    const second = await gmail.syncEmailHistory();
    expect(second).toEqual({ indexed: 0, skipped: 2 });
    // The existence check means a re-sync never re-fetches message bodies.
    expect(gmailStub.users.messages.get).toHaveBeenCalledTimes(2);
  });

  it("isolates one failing message fetch and still indexes the rest", async () => {
    gmailStub.users.messages.list.mockResolvedValue({
      data: { messages: [{ id: "good" }, { id: "gone" }] },
    });
    gmailStub.users.messages.get.mockImplementation(async ({ id }: { id: string }) => {
      if (id === "gone") throw new Error("Requested entity was not found (404)");
      return { data: fullMessage(id) };
    });

    const result = await gmail.syncEmailHistory();
    expect(result).toEqual({ indexed: 1, skipped: 0 });

    const { db } = await import("@/db");
    const { documents } = await import("@/db/schema");
    const names = (await db.select({ name: documents.name }).from(documents)).map((r) => r.name);
    expect(names).toEqual(["gmail-good"]);
  });

  it("clamps count to the 1..200 range", async () => {
    gmailStub.users.messages.list.mockResolvedValue({ data: {} });
    await gmail.syncEmailHistory(500);
    expect(gmailStub.users.messages.list).toHaveBeenCalledWith(
      expect.objectContaining({ maxResults: 200 }),
    );
    await gmail.syncEmailHistory(0);
    expect(gmailStub.users.messages.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ maxResults: 1 }),
    );
  });
});
