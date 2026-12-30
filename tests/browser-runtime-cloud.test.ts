import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => {
  const state = { gotos: [] as string[], browserCloses: 0 };
  const makeBrowser = () => {
    let url = "about:blank";
    const page = {
      goto: async (next: string) => {
        url = next;
        state.gotos.push(next);
      },
      url: () => url,
      route: async () => {},
      close: async () => {},
      isClosed: () => false,
    };
    const context = { newPage: async () => page, close: async () => {} };
    return {
      newContext: async () => context,
      close: async () => {
        state.browserCloses += 1;
      },
      isConnected: () => true,
    };
  };
  return { state, makeBrowser };
});

vi.mock("playwright-core", () => ({
  chromium: {
    connectOverCDP: async () => fake.makeBrowser(),
    launch: async () => fake.makeBrowser(),
  },
}));

// The real guard resolves DNS; keep these tests offline but still rejecting loopback.
vi.mock("@/lib/safe-fetch", () => ({
  assertPublicUrl: async (raw: string | URL) => {
    const url = new URL(String(raw));
    if (url.hostname === "127.0.0.1") throw new Error("blocked");
    return url;
  },
}));

import { closeBrowserSession, getOrOpenBrowserPage } from "@/lib/browser-runtime";

describe("cloud browser sessions", () => {
  beforeEach(() => {
    vi.stubEnv("BROWSER_WS_URL", "ws://cloud.invalid");
    fake.state.gotos.length = 0;
    fake.state.browserCloses = 0;
  });
  afterEach(async () => {
    await closeBrowserSession(1);
    vi.unstubAllEnvs();
  });

  it("reopens the last URL when this instance has no live page", async () => {
    const entry = await getOrOpenBrowserPage(1, "cloud", "https://example.com/cart");
    expect(entry.page.url()).toBe("https://example.com/cart");
  });

  it("keeps the live page and does not navigate again", async () => {
    const first = await getOrOpenBrowserPage(1, "cloud", "https://example.com/");
    fake.state.gotos.length = 0;
    const again = await getOrOpenBrowserPage(1, "cloud", "https://example.com/cart");
    expect(fake.state.gotos).toEqual([]);
    expect(again.pageId).toBe(first.pageId);
  });

  it("does not restore a blocked address", async () => {
    const entry = await getOrOpenBrowserPage(1, "cloud", "http://127.0.0.1/admin");
    expect(fake.state.gotos).toEqual([]);
    expect(entry.page.url()).toBe("about:blank");
  });

  it("disconnects the hosted browser on close so it stops using quota", async () => {
    await getOrOpenBrowserPage(1, "cloud");
    await closeBrowserSession(1);
    expect(fake.state.browserCloses).toBe(1);
  });
});
