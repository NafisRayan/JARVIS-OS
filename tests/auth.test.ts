import { afterAll, describe, expect, it } from "vitest";
import { SESSION_COOKIE, expectedSessionToken, isValidSession } from "@/lib/auth";

const ORIGINAL_PASSPHRASE = process.env.JARVIS_PASSPHRASE;

afterAll(() => {
  process.env.JARVIS_PASSPHRASE = ORIGINAL_PASSPHRASE;
});

describe("session auth", () => {
  it("uses the documented cookie name", () => {
    expect(SESSION_COOKIE).toBe("jarvis_session");
  });

  it("derives a stable token from the passphrase", async () => {
    process.env.JARVIS_PASSPHRASE = "test-pass";
    expect(await expectedSessionToken()).toBe(await expectedSessionToken());
  });

  it("accepts the correct token and rejects others", async () => {
    process.env.JARVIS_PASSPHRASE = "hunter2";
    const good = await expectedSessionToken();
    expect(await isValidSession(good)).toBe(true);
    expect(await isValidSession(`${good}x`)).toBe(false);
    expect(await isValidSession("0".repeat(good.length))).toBe(false);
  });

  it("rejects undefined or empty tokens", async () => {
    process.env.JARVIS_PASSPHRASE = "whatever";
    expect(await isValidSession(undefined)).toBe(false);
    expect(await isValidSession("")).toBe(false);
  });

  it("rotates the token when the passphrase changes", async () => {
    process.env.JARVIS_PASSPHRASE = "first";
    const first = await expectedSessionToken();
    process.env.JARVIS_PASSPHRASE = "second";
    const second = await expectedSessionToken();
    expect(first).not.toBe(second);
    expect(await isValidSession(first)).toBe(false);
    expect(await isValidSession(second)).toBe(true);
  });

  it("falls back to the default passphrase when unset", async () => {
    delete process.env.JARVIS_PASSPHRASE;
    expect(await isValidSession(await expectedSessionToken())).toBe(true);
    expect(await isValidSession("jarvis:jarvis")).toBe(false);
  });
});
