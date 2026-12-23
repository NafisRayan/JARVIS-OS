import { afterAll, describe, expect, it } from "vitest";
import { SESSION_COOKIE, SESSION_TTL_MS, issueSessionToken, isValidSession } from "@/lib/auth";

const ORIGINAL_PASSPHRASE = process.env.JARVIS_PASSPHRASE;

afterAll(() => {
  process.env.JARVIS_PASSPHRASE = ORIGINAL_PASSPHRASE;
});

describe("session auth", () => {
  it("uses the documented cookie name", () => {
    expect(SESSION_COOKIE).toBe("jarvis_session");
  });

  it("issues signed, expiring tokens", async () => {
    process.env.JARVIS_PASSPHRASE = "test-pass";
    const token = await issueSessionToken();
    expect(token).toMatch(/^s1\.\d+\.[0-9a-f]{64}$/);
    expect(await isValidSession(token)).toBe(true);
  });

  it("rejects tampered tokens", async () => {
    process.env.JARVIS_PASSPHRASE = "hunter2";
    const good = await issueSessionToken();
    expect(await isValidSession(`${good}x`)).toBe(false);
    const [p, expiry, sig] = good.split(".");
    expect(await isValidSession(`${p}.${Number(expiry) + 1000}.${sig}`)).toBe(false);
    expect(await isValidSession(`${p}.${expiry}.${"0".repeat(64)}`)).toBe(false);
  });

  it("rejects expired tokens", async () => {
    process.env.JARVIS_PASSPHRASE = "hunter2";
    const old = await issueSessionToken(Date.now() - SESSION_TTL_MS - 1000);
    expect(await isValidSession(old)).toBe(false);
  });

  it("rejects undefined, empty and legacy tokens", async () => {
    process.env.JARVIS_PASSPHRASE = "whatever";
    expect(await isValidSession(undefined)).toBe(false);
    expect(await isValidSession("")).toBe(false);
    // Legacy fixed sha256("jarvis:"+passphrase) cookie must no longer work.
    expect(await isValidSession("0".repeat(64))).toBe(false);
  });

  it("revokes sessions when the passphrase or server key changes", async () => {
    process.env.JARVIS_PASSPHRASE = "first";
    const first = await issueSessionToken();
    process.env.JARVIS_PASSPHRASE = "second";
    expect(await isValidSession(first)).toBe(false);
    const second = await issueSessionToken();
    expect(await isValidSession(second)).toBe(true);
    process.env.JARVIS_SECRET_KEY = "rotated";
    try {
      expect(await isValidSession(second)).toBe(false);
    } finally {
      delete process.env.JARVIS_SECRET_KEY;
    }
  });

  it("falls back to the default passphrase when unset (dev)", async () => {
    delete process.env.JARVIS_PASSPHRASE;
    expect(await isValidSession(await issueSessionToken())).toBe(true);
  });
});
