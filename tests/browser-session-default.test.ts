import { afterEach, describe, expect, it, vi } from "vitest";

const inserted = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock("@/db", () => ({
  db: {
    insert: () => ({
      values: (row: Record<string, unknown>) => {
        inserted.push(row);
        return { returning: async () => [row] };
      },
    }),
  },
}));

import { createBrowserSession, matchesApprovedTarget } from "@/lib/browser-agent";

describe("new browser session mode", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the hosted browser when one is configured", async () => {
    vi.stubEnv("BROWSER_WS_URL", "wss://cloud.invalid");
    expect((await createBrowserSession({ name: "a" })).runtimeMode).toBe("cloud");
  });

  it("uses the local browser when none is configured", async () => {
    vi.stubEnv("BROWSER_WS_URL", "");
    vi.stubEnv("BROWSERBASE_WS_URL", "");
    vi.stubEnv("STEEL_WS_URL", "");
    expect((await createBrowserSession({ name: "b" })).runtimeMode).toBe("host");
  });
});

describe("approved action on a reloaded page", () => {
  const button = { ref: "e2", role: "button", name: "Place Order", tag: "button", type: "submit" };

  it("runs when the ref still points at the same element", () => {
    expect(matchesApprovedTarget(button, { ...button })).toBe(true);
  });

  it("is refused when the ref now points at another element", () => {
    expect(matchesApprovedTarget(button, { ...button, name: "Delete account" })).toBe(false);
    expect(matchesApprovedTarget(button, undefined)).toBe(false);
    expect(matchesApprovedTarget(undefined, button)).toBe(false);
  });
});
