import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserSnapshotElement } from "@/lib/browser-runtime";

process.env.DATABASE_URL = "pglite:";

type Tools = Record<string, { execute: (input: Record<string, unknown>) => Promise<string> }>;

const h = vi.hoisted(() => ({
  elements: [] as unknown[],
  clicks: [] as string[],
  keys: [] as string[],
  mouse: 0,
  typed: 0,
  gotos: [] as string[],
  connects: 0,
  launches: 0,
  closes: 0,
  gotoFails: false,
  /** The page loads but still exceeds the navigation timeout. */
  gotoSlow: false,
  /** Set when a timed-out navigation could still finish by itself later. */
  lateLoad: null as null | (() => void),
  gotoLate: false,
  contextFails: false,
  lastBrowser: null as null | { connected: boolean },
  prompts: [] as string[],
  model: (async () => {}) as (tools: unknown) => Promise<void>,
}));

vi.mock("playwright-core", () => {
  const makeBrowser = () => {
    const live = { connected: true };
    h.lastBrowser = live;
    let url = "about:blank";
    const page = {
      goto: async (next: string) => {
        if (h.gotoFails) throw new Error("net::ERR_FAILED");
        if (h.gotoLate) {
          h.lateLoad = () => void (url = next);
          throw new Error("Timeout 20000ms exceeded");
        }
        url = next;
        if (h.gotoSlow) throw new Error("Timeout 20000ms exceeded");
        h.gotos.push(next);
      },
      url: () => url,
      context: () => ({
        newCDPSession: async () => ({
          send: async (method: string) => {
            if (method === "Page.stopLoading") h.lateLoad = null;
          },
          detach: async () => {},
        }),
      }),
      title: async () => "Page",
      route: async () => {},
      isClosed: () => false,
      waitForLoadState: async () => {},
      waitForTimeout: async () => {},
      evaluate: async () => ({ textExcerpt: "", elements: h.elements }),
      screenshot: async () => Buffer.from("x"),
      keyboard: { press: async (key: string) => void h.keys.push(key), type: async () => void (h.typed += 1) },
      mouse: { click: async () => void (h.mouse += 1), wheel: async () => {} },
      locator: (selector: string) => {
        const loc = {
          first: () => loc,
          count: async () => 1,
          scrollIntoViewIfNeeded: async () => {},
          click: async () => void h.clicks.push(selector),
          fill: async () => {},
        };
        return loc;
      },
    };
    return {
      newContext: async () => {
        if (h.contextFails) throw new Error("context failed");
        return { newPage: async () => page };
      },
      close: async () => {
        live.connected = false;
        h.closes += 1;
      },
      isConnected: () => live.connected,
    };
  };
  return {
    chromium: {
      connectOverCDP: async () => ((h.connects += 1), makeBrowser()),
      launch: async () => ((h.launches += 1), makeBrowser()),
    },
  };
});
vi.mock("@/lib/safe-fetch", () => ({ assertPublicUrl: async (raw: string | URL) => new URL(String(raw)) }));
vi.mock("@/lib/ai", () => ({ getChatModel: async () => ({}) }));
vi.mock("@/lib/providers", () => ({ getActiveProvider: async () => ({ model: "fake" }) }));
vi.mock("@/lib/usage", () => ({ logUsage: async () => {} }));
vi.mock("ai", async (orig) => ({
  ...(await orig<typeof import("ai")>()),
  generateText: async (opts: { tools: unknown; messages: { content: string }[] }) => {
    h.prompts.push(opts.messages.at(-1)?.content ?? "");
    await h.model(opts.tools);
    return { text: "ok", usage: {} };
  },
}));

import { createBrowserSession, getBrowserSession, runManualBrowserAction, streamBrowserTurn } from "@/lib/browser-agent";
import { closeBrowserSession, getOrOpenBrowserPage } from "@/lib/browser-runtime";

const PAGE = "https://shop.example.com/cart";
const order: BrowserSnapshotElement = { ref: "e1", role: "button", name: "Place Order", tag: "button", type: "submit" };
const field: BrowserSnapshotElement = { ref: "e2", role: "text", name: "Address", tag: "input", type: "text" };

let id: number;
const setModel = (fn: (tools: Tools) => Promise<unknown>) => {
  h.model = async (tools) => void (await fn(tools as Tools));
};
async function turn(options: Omit<Parameters<typeof streamBrowserTurn>[0], "sessionId">) {
  const events = [];
  for await (const ev of streamBrowserTurn({ sessionId: id, ...options })) events.push(ev);
  return events;
}
/** Runs a turn that ends with the given tool call waiting for approval. */
async function suspendOn(tool: string, input: Record<string, unknown>) {
  setModel(async (t) => {
    await t.browser_open.execute({ url: PAGE });
    await t[tool].execute(input);
  });
  await turn({ prompt: "buy it" });
  const pending = (await getBrowserSession(id))!.pendingAction!;
  expect(pending.tool).toBe(tool);
  setModel(async () => {});
  return () => turn({ approvalDecision: { actionId: pending.actionId, approved: true } });
}
const askHuman = () =>
  setModel(async (t) => {
    await t.browser_open.execute({ url: PAGE });
    await t.browser_wait_for_human.execute({ reason: "log in" });
  });
const loseInstance = () => closeBrowserSession(id);

beforeAll(async () => {
  const { db } = await import("@/db");
  const { createTables } = await import("./helpers/ddl");
  await createTables(db as never);
});
beforeEach(async () => {
  vi.stubEnv("BROWSER_WS_URL", "ws://cloud.invalid");
  Object.assign(h, {
    elements: [order, field], clicks: [], keys: [], mouse: 0, typed: 0, gotos: [], prompts: [],
    connects: 0, launches: 0, closes: 0, gotoFails: false, gotoSlow: false, gotoLate: false, lateLoad: null, contextFails: false,
  });
  id = (await createBrowserSession({ name: "t" })).id;
});
afterEach(async () => {
  await closeBrowserSession(id);
  vi.unstubAllEnvs();
});

describe("safe mode after a resumed turn", () => {
  it("still asks before a risky click that follows an approved action", async () => {
    const approve = await suspendOn("browser_press", { key: "Enter" });
    setModel((t) => t.browser_click.execute({ ref: "e1" }));
    await approve();
    expect(h.clicks).toEqual([]);
    expect((await getBrowserSession(id))!.pendingAction?.tool).toBe("browser_click");
  });

  it("still asks before a risky click that follows a human takeover", async () => {
    setModel(async (t) => {
      await t.browser_open.execute({ url: PAGE });
      await t.browser_wait_for_human.execute({ reason: "log in" });
    });
    await turn({ prompt: "go" });
    setModel((t) => t.browser_click.execute({ ref: "e1" }));
    await turn({ resumeHuman: true });
    expect(h.clicks).toEqual([]);
    expect((await getBrowserSession(id))!.pendingAction?.tool).toBe("browser_click");
  });

  it("does not act on a ref it has no snapshot for", async () => {
    let reply = "";
    setModel(async (t) => (reply = await t.browser_click.execute({ ref: "e1" })));
    await turn({ prompt: "go" });
    expect(h.clicks).toEqual([]);
    expect(reply).toMatch(/browser_snapshot/);
  });
});

describe("stopping a turn", () => {
  it("does not run actions that were still queued", async () => {
    const ctrl = new AbortController();
    setModel(async (t) => {
      await t.browser_open.execute({ url: PAGE });
      ctrl.abort();
      await Promise.all(["Tab", "Tab", "Escape"].map((key) => t.browser_press.execute({ key })));
    });
    await turn({ prompt: "go", abortSignal: ctrl.signal });
    expect(h.keys).toEqual([]);
  });
});

describe("parallel tool calls", () => {
  it("checks each call against the page it will act on", async () => {
    setModel((t) => Promise.all([t.browser_open.execute({ url: PAGE }), t.browser_click.execute({ ref: "e1" })]));
    await turn({ prompt: "go" });
    expect(h.clicks).toEqual([]);
    expect((await getBrowserSession(id))!.pendingAction?.tool).toBe("browser_click");
  });
});

describe("approved action after the browser was lost", () => {
  it("runs when the page is the same", async () => {
    const approve = await suspendOn("browser_click", { ref: "e1" });
    await loseInstance();
    await approve();
    expect(h.clicks).toHaveLength(1);
  });

  it("is dropped when typed form data is gone", async () => {
    h.elements = [order, { ...field, value: "12 Main St" }];
    const approve = await suspendOn("browser_click", { ref: "e1" });
    await loseInstance();
    h.elements = [order, field];
    await approve();
    expect(h.clicks).toEqual([]);
  });

  it("is dropped when a password may have been typed", async () => {
    h.elements = [order, { ...field, type: "password" }];
    const approve = await suspendOn("browser_click", { ref: "e1" });
    await loseInstance();
    await approve();
    expect(h.clicks).toEqual([]);
  });

  it("is dropped when several elements look the same", async () => {
    const del = { ...order, name: "Delete" };
    h.elements = [del, { ...del, ref: "e2" }];
    const approve = await suspendOn("browser_click", { ref: "e1" });
    await loseInstance();
    await approve();
    expect(h.clicks).toEqual([]);
  });

  it("is dropped when something else reopened the page before the approval", async () => {
    const approve = await suspendOn("browser_press", { key: "Enter" });
    await loseInstance();
    await runManualBrowserAction((await getBrowserSession(id))!, { action: "screenshot" });
    await approve();
    expect(h.keys).toEqual([]);
  });

  it("shows the reloaded page when it is dropped", async () => {
    const approve = await suspendOn("browser_press", { key: "Enter" });
    await loseInstance();
    expect((await approve()).some((ev) => ev.type === "viewport")).toBe(true);
  });

  it("is dropped when rich text is gone", async () => {
    const editor = { ref: "e2", role: "div", name: "Message", tag: "div" };
    h.elements = [order, { ...editor, value: "Hello" }];
    const approve = await suspendOn("browser_click", { ref: "e1" });
    await loseInstance();
    h.elements = [order, editor];
    await approve();
    expect(h.clicks).toEqual([]);
  });

  it("is dropped when the old page cannot be reopened", async () => {
    const approve = await suspendOn("browser_press", { key: "Enter" });
    await loseInstance();
    h.gotoFails = true;
    await approve();
    expect(h.keys).toEqual([]);
    expect((await getBrowserSession(id))!.pendingAction).toBeNull();
  });
});

describe("other work after the browser was lost", () => {
  it("tells the model a manual step may be lost", async () => {
    setModel(async (t) => {
      await t.browser_open.execute({ url: PAGE });
      await t.browser_wait_for_human.execute({ reason: "log in" });
    });
    await turn({ prompt: "go" });
    await loseInstance();
    setModel(async () => {});
    await turn({ resumeHuman: true });
    expect(h.prompts.at(-1)).toMatch(/reloaded/);
  });

  it("answers a manual click on the old page with the new view instead of clicking", async () => {
    const { session } = await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE });
    await loseInstance();
    const result = await runManualBrowserAction(session, { action: "clickAt", x: 5, y: 5 });
    expect(h.mouse).toBe(0);
    expect(result.notice).toMatch(/reloaded/);
    expect(result.session.lastScreenshot).toBe(result.screenshot);
    expect(result.screenshot).toMatch(/^data:image/);
  });

  it("keeps the saved URL when the page cannot be reopened, and reopens it later", async () => {
    const { session } = await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE });
    await loseInstance();
    h.gotoFails = true;
    const refused = await runManualBrowserAction(session, { action: "clickAt", x: 5, y: 5 });
    expect(refused.session.currentUrl).toBe(PAGE);
    expect(refused.notice).toMatch(/could not be reopened/);

    h.gotoFails = false;
    h.gotos = [];
    await runManualBrowserAction(refused.session, { action: "screenshot" });
    expect(h.gotos).toEqual([PAGE]);
  });

  it("refuses a click on the blank view when the retry loads the page but times out", async () => {
    await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE });
    await loseInstance();
    h.gotoFails = true;
    const blank = await runManualBrowserAction((await getBrowserSession(id))!, { action: "screenshot" });
    h.gotoFails = false;
    h.gotoSlow = true;
    const refused = await runManualBrowserAction(blank.session, { action: "clickAt", x: 5, y: 5 });
    expect(refused.notice).toBeTruthy();
    expect(h.mouse).toBe(0);
  });

  it("refuses a click on the old view after a navigation that timed out", async () => {
    const { session } = await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE });
    h.gotoSlow = true;
    await expect(
      runManualBrowserAction(session, { action: "navigate", url: "https://slow.example.com/" }),
    ).rejects.toThrow(/Timeout/);
    const refused = await runManualBrowserAction((await getBrowserSession(id))!, { action: "clickAt", x: 5, y: 5 });
    expect(refused.notice).toBeTruthy();
    expect(h.mouse).toBe(0);
  });

  it("cancels a timed-out navigation so the page cannot change after the screenshot", async () => {
    h.gotoLate = true;
    await expect(
      runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE }),
    ).rejects.toThrow(/Timeout/);
    expect(h.lateLoad).toBeNull();
  });

  describe("when a restore fails in the middle of a turn", () => {
    const LATER = "https://shop.example.com/checkout";
    const loseThenFail = async (t: Tools) => {
      await t.browser_open.execute({ url: LATER });
      await loseInstance();
      h.gotoFails = true;
      await t.browser_snapshot.execute({});
    };
    beforeEach(async () => {
      await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE });
    });

    it("reopens the latest page, not the one the turn started on", async () => {
      setModel(async (t) => {
        await loseThenFail(t);
        h.gotoFails = false;
        h.gotos = [];
        await t.browser_snapshot.execute({});
      });
      await turn({ prompt: "go" });
      expect(h.gotos).toEqual([LATER]);
    });

    it("saves the latest page", async () => {
      setModel(loseThenFail);
      await turn({ prompt: "go" });
      expect((await getBrowserSession(id))!.currentUrl).toBe(LATER);
    });
  });

  it("saves the page the user was shown when a turn is stopped or fails", async () => {
    setModel(async (t) => {
      await t.browser_open.execute({ url: PAGE });
      throw new Error("model failed");
    });
    await turn({ prompt: "go" });
    const session = (await getBrowserSession(id))!;
    expect(session.currentUrl).toBe(PAGE);
    expect(session.screenshotPageId).toBeTruthy();
  });

  it("keeps the saved URL when an agent turn sees only a blank page", async () => {
    await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE });
    await loseInstance();
    h.gotoFails = true;
    setModel((t) => t.browser_snapshot.execute({}));
    await turn({ prompt: "go" });
    expect((await getBrowserSession(id))!.currentUrl).toBe(PAGE);
  });

  it.each([
    { action: "clickAt", x: 5, y: 5 },
    { action: "typeText", text: "hi" },
  ] as const)("refuses $action aimed at a page held by another instance", async (input) => {
    await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE });
    // Another instance showed the user its own page; this one still holds the older page.
    const { db } = await import("@/db");
    const { browserSessions } = await import("@/db/schema");
    await db.update(browserSessions).set({ screenshotPageId: "other-instance" });
    const refused = await runManualBrowserAction((await getBrowserSession(id))!, input);
    expect(refused.notice).toBeTruthy();
    expect([h.mouse, h.typed]).toEqual([0, 0]);

    const accepted = await runManualBrowserAction(refused.session, input);
    expect(accepted.notice).toBeUndefined();
    expect(h.mouse + h.typed).toBe(1);
  });

  it("accepts a manual click on the page an agent turn just showed", async () => {
    setModel((t) => t.browser_open.execute({ url: PAGE }));
    await turn({ prompt: "go" });
    const result = await runManualBrowserAction((await getBrowserSession(id))!, { action: "clickAt", x: 5, y: 5 });
    expect(result.notice).toBeUndefined();
    expect(h.mouse).toBe(1);
  });

  it("warns about a lost manual step even if a screenshot reopened the page first", async () => {
    askHuman();
    await turn({ prompt: "go" });
    await loseInstance();
    await runManualBrowserAction((await getBrowserSession(id))!, { action: "screenshot" });
    setModel(async () => {});
    await turn({ resumeHuman: true });
    expect(h.prompts.at(-1)).toMatch(/reloaded/);
  });

  it("reopens the page the agent was on, not the one the turn started with", async () => {
    setModel(async (t) => {
      await t.browser_open.execute({ url: PAGE });
      h.lastBrowser!.connected = false;
      await t.browser_snapshot.execute({});
    });
    await turn({ prompt: "go" });
    expect(h.gotos).toEqual([PAGE, PAGE]);
  });
});

describe("opening a browser", () => {
  it("connects once for simultaneous requests", async () => {
    await Promise.all([getOrOpenBrowserPage(id, "cloud"), getOrOpenBrowserPage(id, "cloud")]);
    expect(h.connects).toBe(1);
  });

  it("disconnects when page setup fails", async () => {
    h.contextFails = true;
    await expect(getOrOpenBrowserPage(id, "cloud")).rejects.toThrow("context failed");
    expect(h.closes).toBe(1);
  });

  it("uses the hosted browser for old Host sessions on Vercel", async () => {
    vi.stubEnv("VERCEL", "1");
    await getOrOpenBrowserPage(id, "host");
    expect([h.connects, h.launches]).toEqual([1, 0]);
  });
});
