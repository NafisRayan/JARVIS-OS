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
  /** Clicking an element follows a link: same browser page, new content. */
  linkTo: null as null | string,
  screenshotFails: false,
  onGoto: null as null | (() => Promise<unknown>),
  onClick: null as null | (() => Promise<unknown>),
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
        await h.onGoto?.();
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
      screenshot: async () => {
        if (h.screenshotFails) throw new Error("screenshot failed");
        return Buffer.from("x");
      },
      keyboard: { press: async (key: string) => void h.keys.push(key), type: async () => void (h.typed += 1) },
      mouse: { click: async () => void (h.mouse += 1), wheel: async () => {} },
      locator: (selector: string) => {
        const loc = {
          first: () => loc,
          count: async () => 1,
          scrollIntoViewIfNeeded: async () => {},
          click: async () => {
            h.clicks.push(selector);
            await h.onClick?.();
            if (h.linkTo) url = h.linkTo;
          },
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

import {
  createBrowserSession,
  getBrowserSession,
  runManualBrowserAction,
  streamBrowserTurn,
  updateBrowserSession,
} from "@/lib/browser-agent";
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
/** A click by a user looking at the screenshot in `seen`. */
const clickOn = async (seen: { screenshotPageId: string | null }) =>
  runManualBrowserAction((await getBrowserSession(id))!, {
    action: "clickAt",
    x: 5,
    y: 5,
    viewId: seen.screenshotPageId,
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
    linkTo: null, screenshotFails: false, onGoto: null, onClick: null,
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

describe("manual input after a turn the user did not see", () => {
  const OTHER = "https://other.example.com/";
  const link: BrowserSnapshotElement = { ref: "e1", role: "link", name: "Next", tag: "a", href: OTHER };
  let seen: Awaited<ReturnType<typeof runManualBrowserAction>>["session"];
  beforeEach(async () => {
    seen = (await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE })).session;
    h.elements = [link];
  });
  const expectRefused = async () => {
    const refused = await clickOn(seen);
    expect(refused.notice).toBeTruthy();
    expect(h.mouse).toBe(0);
    await clickOn(refused.session);
    expect(h.mouse).toBe(1);
  };

  it("refuses a click when the failed turn opened another site", async () => {
    setModel(async (t) => {
      await t.browser_open.execute({ url: OTHER });
      throw new Error("model failed");
    });
    await turn({ prompt: "go" });
    await expectRefused();
  });

  it("refuses a click when the failed turn followed a link in the same browser page", async () => {
    setModel(async (t) => {
      await t.browser_snapshot.execute({});
      h.linkTo = OTHER;
      await t.browser_click.execute({ ref: "e1" });
      throw new Error("model failed");
    });
    await turn({ prompt: "go" });
    expect(h.clicks).toHaveLength(1);
    await expectRefused();
  });

  it("refuses a click when the stream was dropped before the turn could finish", async () => {
    setModel(async (t) => {
      await t.browser_snapshot.execute({});
      h.linkTo = OTHER;
      await t.browser_click.execute({ ref: "e1" });
    });
    for await (const ev of streamBrowserTurn({ sessionId: id, prompt: "go" })) if (ev.type === "tool") break;
    expect(h.clicks).toHaveLength(1);
    await expectRefused();
  });

  it("refuses a click when the last action worked but its screenshot failed", async () => {
    h.screenshotFails = true;
    await expect(clickOn(seen)).rejects.toThrow(/screenshot failed/);
    h.screenshotFails = false;
    h.mouse = 0;
    await expectRefused();
  });

  it("refuses input that does not say which view it was aimed at", async () => {
    const session = (await getBrowserSession(id))!;
    const refused = await runManualBrowserAction(session, { action: "typeText", text: "hi" });
    expect(refused.notice).toBeTruthy();
    expect(h.typed).toBe(0);
  });

  it("tells the client which view each streamed screenshot is", async () => {
    setModel((t) => t.browser_open.execute({ url: OTHER }));
    const view = (await turn({ prompt: "go" })).findLast((ev) => ev.type === "viewport");
    expect(view).toMatchObject({ viewId: (await getBrowserSession(id))!.screenshotPageId });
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

  it("does not ask for a takeover that was still queued", async () => {
    const ctrl = new AbortController();
    setModel(async (t) => {
      ctrl.abort();
      await t.browser_wait_for_human.execute({ reason: "log in" });
    });
    await turn({ prompt: "go", abortSignal: ctrl.signal });
    expect((await getBrowserSession(id))!.pendingAction).toBeNull();
  });
});

describe("parallel tool calls", () => {
  it("checks each call against the page it will act on", async () => {
    setModel((t) => Promise.all([t.browser_open.execute({ url: PAGE }), t.browser_click.execute({ ref: "e1" })]));
    await turn({ prompt: "go" });
    expect(h.clicks).toEqual([]);
    expect((await getBrowserSession(id))!.pendingAction?.tool).toBe("browser_click");
  });

  it("opens the page before handing it to the user", async () => {
    setModel((t) =>
      Promise.all([t.browser_open.execute({ url: PAGE }), t.browser_wait_for_human.execute({ reason: "log in" })]),
    );
    await turn({ prompt: "go" });
    expect(h.gotos).toEqual([PAGE]);
    const session = (await getBrowserSession(id))!;
    expect(session.status).toBe("waiting-human");
    expect(session.screenshotPageId).toMatch(new RegExp(`^${session.pendingAction!.pageId}:`));
  });

  it("does not replace a waiting approval with a takeover request", async () => {
    setModel(async (t) => {
      await t.browser_open.execute({ url: PAGE });
      await Promise.all([
        t.browser_click.execute({ ref: "e1" }),
        t.browser_wait_for_human.execute({ reason: "log in" }),
      ]);
    });
    await turn({ prompt: "go" });
    expect((await getBrowserSession(id))!.pendingAction?.tool).toBe("browser_click");
  });
});

describe("an approval handled by another instance", () => {
  /** What another instance does to the saved session when it takes the approval. */
  const handledElsewhere = () => updateBrowserSession(id, { status: "running", pendingAction: null });
  const askThen = (after: () => Promise<unknown>) =>
    setModel(async (t) => {
      await t.browser_open.execute({ url: PAGE });
      await t.browser_click.execute({ ref: "e1" });
      await after();
    });
  const saved = async () => {
    const { status, pendingAction } = (await getBrowserSession(id))!;
    return { status, pendingAction };
  };
  const untouched = { status: "running", pendingAction: null };

  it("does not come back when the turn ends", async () => {
    askThen(handledElsewhere);
    const done = (await turn({ prompt: "go" })).findLast((ev) => ev.type === "done");
    expect(await saved()).toEqual(untouched);
    expect(done?.session.pendingAction).toBeNull();
  });

  it("does not come back when the turn fails", async () => {
    askThen(async () => {
      await handledElsewhere();
      throw new Error("model failed");
    });
    await turn({ prompt: "go" });
    expect(await saved()).toEqual(untouched);
  });

  it("does not come back when the stream is dropped", async () => {
    askThen(handledElsewhere);
    for await (const ev of streamBrowserTurn({ sessionId: id, prompt: "go" })) if (ev.type === "tool") break;
    expect(await saved()).toEqual(untouched);
  });

  it("is taken before the action runs, so nobody else can approve it meanwhile", async () => {
    const approve = await suspendOn("browser_click", { ref: "e1" });
    let during: unknown = "not clicked";
    h.onClick = async () => (during = (await getBrowserSession(id))!.pendingAction);
    await approve();
    expect(during).toBeNull();
  });

  it("does not run when it was taken while this instance was still checking the page", async () => {
    const approve = await suspendOn("browser_click", { ref: "e1" });
    await loseInstance();
    h.onGoto = handledElsewhere;
    const events = await approve();
    expect(h.clicks).toEqual([]);
    expect(events.at(-1)).toMatchObject({ type: "error", message: expect.stringMatching(/already/) });
    expect(await saved()).toEqual(untouched);
  });

  it("does not run twice after the action failed", async () => {
    const approve = await suspendOn("browser_click", { ref: "e1" });
    h.onClick = async () => {
      throw new Error("click timed out");
    };
    await approve();
    await approve();
    expect(h.clicks).toHaveLength(1);
  });
});

describe("a turn that fails", () => {
  it("hides a failed query from the user but logs it", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error('Failed query: select "secret_sql"');
    setModel(async () => {
      throw failure;
    });
    const events = await turn({ prompt: "go" });
    const calls = [...logged.mock.calls];
    logged.mockRestore();
    expect(events.at(-1)).toEqual({ type: "error", message: "Browser agent failed." });
    expect(calls).toContainEqual([failure]);
  });

  it("does not log a turn the user stopped", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const ctrl = new AbortController();
    setModel(async () => {
      ctrl.abort();
      throw new DOMException("stopped", "AbortError");
    });
    await turn({ prompt: "go", abortSignal: ctrl.signal });
    const calls = [...logged.mock.calls];
    logged.mockRestore();
    expect(calls).toEqual([]);
  });
});

describe("a stream dropped before the turn could finish", () => {
  const dropAtFirstTool = async () => {
    for await (const ev of streamBrowserTurn({ sessionId: id, prompt: "go" })) if (ev.type === "tool") break;
    return (await getBrowserSession(id))!;
  };

  it("does not leave the session running", async () => {
    setModel((t) => t.browser_open.execute({ url: PAGE }));
    expect((await dropAtFirstTool()).status).toBe("idle");
  });

  it("keeps a pending approval", async () => {
    setModel(async (t) => {
      await t.browser_open.execute({ url: PAGE });
      await t.browser_click.execute({ ref: "e1" });
    });
    const session = await dropAtFirstTool();
    expect(session.status).toBe("waiting-approval");
    expect(session.pendingAction?.tool).toBe("browser_click");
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
    const result = await clickOn(session);
    expect(h.mouse).toBe(0);
    expect(result.notice).toMatch(/reloaded/);
    expect(result.session.lastScreenshot).toBe(result.screenshot);
    expect(result.screenshot).toMatch(/^data:image/);
  });

  it("keeps the saved URL when the page cannot be reopened, and reopens it later", async () => {
    const { session } = await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE });
    await loseInstance();
    h.gotoFails = true;
    const refused = await clickOn(session);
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
    const refused = await clickOn(blank.session);
    expect(refused.notice).toBeTruthy();
    expect(h.mouse).toBe(0);
  });

  it("refuses a click on the old view after a navigation that timed out", async () => {
    const { session } = await runManualBrowserAction((await getBrowserSession(id))!, { action: "navigate", url: PAGE });
    h.gotoSlow = true;
    await expect(
      runManualBrowserAction(session, { action: "navigate", url: "https://slow.example.com/" }),
    ).rejects.toThrow(/Timeout/);
    const refused = await clickOn((await getBrowserSession(id))!);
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
    const seen = (await getBrowserSession(id))!;
    const refused = await runManualBrowserAction(seen, { ...input, viewId: seen.screenshotPageId });
    expect(refused.notice).toBeTruthy();
    expect([h.mouse, h.typed]).toEqual([0, 0]);

    const accepted = await runManualBrowserAction(refused.session, {
      ...input,
      viewId: refused.session.screenshotPageId,
    });
    expect(accepted.notice).toBeUndefined();
    expect(h.mouse + h.typed).toBe(1);
  });

  it("accepts a manual click on the page an agent turn just showed", async () => {
    setModel((t) => t.browser_open.execute({ url: PAGE }));
    await turn({ prompt: "go" });
    const result = await clickOn((await getBrowserSession(id))!);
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
