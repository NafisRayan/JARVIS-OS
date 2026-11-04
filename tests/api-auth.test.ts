import { afterAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/auth/route";

const ORIGINAL = process.env.JARVIS_PASSPHRASE;

afterAll(() => {
  process.env.JARVIS_PASSPHRASE = ORIGINAL;
});

function authRequest(passphrase?: string) {
  return new Request("http://localhost:3000/api/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(passphrase === undefined ? {} : { passphrase }),
  });
}

describe("POST /api/auth", () => {
  it("sets the session cookie for the correct passphrase", async () => {
    process.env.JARVIS_PASSPHRASE = "test-pass";
    const res = await POST(authRequest("test-pass"));
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("jarvis_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
  });

  it("rejects a wrong passphrase with 401", async () => {
    process.env.JARVIS_PASSPHRASE = "test-pass";
    const res = await POST(authRequest("wrong"));
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("rejects a missing passphrase with 401", async () => {
    process.env.JARVIS_PASSPHRASE = "test-pass";
    const res = await POST(authRequest(undefined));
    expect(res.status).toBe(401);
  });

  it("falls back to the default passphrase when env is unset", async () => {
    delete process.env.JARVIS_PASSPHRASE;
    const res = await POST(authRequest("jarvis"));
    expect(res.status).toBe(200);
    const wrong = await POST(authRequest("not-the-default"));
    expect(wrong.status).toBe(401);
  });
});
