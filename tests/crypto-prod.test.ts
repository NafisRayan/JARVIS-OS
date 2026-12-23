import { afterEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

const env = process.env as Record<string, string | undefined>;
const saved = { NODE_ENV: env.NODE_ENV, K: env.JARVIS_SECRET_KEY, P: env.JARVIS_PASSPHRASE };

afterEach(() => {
  env.NODE_ENV = saved.NODE_ENV;
  for (const [k, v] of [["JARVIS_SECRET_KEY", saved.K], ["JARVIS_PASSPHRASE", saved.P]] as const) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
});

describe("secrets key", () => {
  it("refuses to encrypt in production without any configured key", () => {
    env.NODE_ENV = "production";
    delete env.JARVIS_SECRET_KEY;
    delete env.JARVIS_PASSPHRASE;
    expect(() => encryptSecret("x")).toThrow(/JARVIS_SECRET_KEY/);
  });

  it("round-trips with an explicit key in production", () => {
    env.NODE_ENV = "production";
    env.JARVIS_SECRET_KEY = "k".repeat(32);
    expect(decryptSecret(encryptSecret("hello"))).toBe("hello");
  });
});
