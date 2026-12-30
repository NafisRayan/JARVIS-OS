// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBrowserStudio } from "@/components/browser/useBrowserStudio";

const base = {
  id: 1, name: "t", runtimeMode: "cloud", approvalMode: "safe", status: "idle", currentUrl: "https://a.example/",
  pageTitle: "A", lastScreenshot: "data:old", screenshotPageId: "p:old", pendingAction: null, lastError: null, updatedAt: "",
};
let stored: Record<string, unknown>;
let actions: Record<string, unknown>[];
/** Replaces the session list or create response. */
let sessionsReply: (() => Response) | null;
let turn: (signal: AbortSignal) => Promise<Response>;

const lines = (...events: unknown[]) => new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
const submit = { preventDefault() {} } as React.FormEvent;

beforeEach(() => {
  stored = { ...base };
  actions = [];
  sessionsReply = null;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/actions")) {
      actions.push(JSON.parse(String(init?.body)));
      return Response.json({ session: stored });
    }
    if (url === "/api/browser" && init?.method === "POST") return turn(init.signal!);
    if (url.startsWith("/api/browser/sessions?id=")) return Response.json({ session: stored, messages: [] });
    if (url === "/api/browser/sessions" && sessionsReply) return sessionsReply();
    if (url === "/api/browser/sessions") return Response.json({ sessions: [stored] });
    return Response.json({});
  });
});
afterEach(() => vi.unstubAllGlobals());

async function open() {
  const { result } = renderHook(() => useBrowserStudio(true));
  await waitFor(() => expect(result.current.selected?.id).toBe(1));
  act(() => result.current.setPrompt("go"));
  return result;
}

describe("agent browser errors", () => {
  it("explains a crashed request instead of showing a JSON parse error", async () => {
    const result = await open();
    sessionsReply = () => new Response(null, { status: 500 });
    await act(() => result.current.handleCreateSession());
    expect(result.current.error).toBe("Could not create session. (HTTP 500)");
  });

  it("shows why the session list could not load", async () => {
    sessionsReply = () => Response.json({ error: "schema is out of date" }, { status: 500 });
    const { result } = renderHook(() => useBrowserStudio(true));
    await waitFor(() => expect(result.current.error).toBe("schema is out of date"));
  });
});

describe("agent browser view", () => {
  it("sends the id of the screenshot on screen with manual input", async () => {
    const result = await open();
    await act(() => result.current.runManual({ action: "typeText", text: "hi" }));
    expect(actions).toEqual([{ action: "typeText", text: "hi", viewId: "p:old" }]);
  });

  it("follows the view id of streamed screenshots", async () => {
    const result = await open();
    turn = async () => lines({ type: "viewport", url: "https://b.example/", title: "B", screenshot: "data:b", viewId: "p:b" }, { type: "done", session: { ...stored, lastScreenshot: "data:b", screenshotPageId: "p:b" } });
    await act(() => result.current.handleSend(submit));
    expect(result.current.selected).toMatchObject({ lastScreenshot: "data:b", screenshotPageId: "p:b" });
  });

  it("shows the latest page after a turn fails", async () => {
    const result = await open();
    turn = async () => {
      stored = { ...stored, status: "error", lastScreenshot: "data:new", screenshotPageId: "p:new" };
      return lines({ type: "error", message: "model failed" });
    };
    await act(() => result.current.handleSend(submit));
    await waitFor(() => expect(result.current.selected?.lastScreenshot).toBe("data:new"));
    expect(result.current.error).toBe("model failed");
  });

  it("shows the latest page after Stop, once the server has finished the turn", async () => {
    const result = await open();
    stored = { ...stored, status: "running" };
    turn = (signal) =>
      new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(new DOMException("stopped", "AbortError"))),
      );
    let sending!: Promise<void>;
    act(() => void (sending = result.current.handleSend(submit)));
    await waitFor(() => expect(result.current.streaming).toBe(true));
    await act(async () => {
      result.current.stopStreaming();
      setTimeout(() => (stored = { ...stored, status: "error", lastScreenshot: "data:new", screenshotPageId: "p:new" }), 300);
      await sending;
    });
    await waitFor(() => expect(result.current.selected?.lastScreenshot).toBe("data:new"), { timeout: 4000 });
    expect(result.current.streaming).toBe(false);
  });
});
