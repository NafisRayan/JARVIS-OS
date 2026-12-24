// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, renderHook, act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UIMessage } from "ai";
import { MessageList } from "@/components/chat/MessageList";
import { TooltipProvider } from "@/components/ui/tooltip";
import { fitWithin } from "@/lib/image-shrink";
import { useVoiceOut } from "@/hooks/useVoiceOut";

const user = (text: string, extra: UIMessage["parts"] = []): UIMessage => ({ id: "u1", role: "user", parts: [{ type: "text", text }, ...extra] });
const reply = (text: string, extra: unknown[] = []): UIMessage => ({ id: "a1", role: "assistant", parts: [...(extra as UIMessage["parts"]), { type: "text", text }] });

function list(messages: UIMessage[], streaming = false) {
  const on = { onFollowup: vi.fn(), onRegenerate: vi.fn(), onReadAloud: vi.fn(), onSelectVersion: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onApprove: vi.fn(), onDismissError: vi.fn() };
  render(
    <TooltipProvider>
      <MessageList messages={messages} streaming={streaming} storageError={false} error="" followups={[]} {...on} />
    </TooltipProvider>,
  );
  return on;
}

describe("chat messages", () => {
  it("editing loses nothing until it is sent, and can be cancelled", async () => {
    const u = userEvent.setup();
    const { onEdit } = list([user("first"), reply("answer")]);
    await u.click(screen.getByRole("button", { name: "Edit" }));
    const box = screen.getByRole("textbox", { name: "Edit message" });
    await u.clear(box);
    await u.type(box, "changed");
    expect(screen.getByText("answer")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("first")).toBeInTheDocument();
    expect(onEdit).not.toHaveBeenCalled();

    await u.click(screen.getByRole("button", { name: "Edit" }));
    await u.type(screen.getByRole("textbox", { name: "Edit message" }), " again{Enter}");
    expect(onEdit).toHaveBeenCalledExactlyOnceWith("u1", "first again");
  });

  it("shows it is thinking from send until the reply has something to read", () => {
    const tool = { type: "tool-web_search", toolCallId: "t", state: "input-available", input: {} };
    const empty = { id: "a1", role: "assistant", parts: [{ type: "step-start" }, { type: "text", text: "" }] } as UIMessage;
    const cases: [UIMessage[], boolean, boolean][] = [
      [[user("hi")], true, true],
      [[user("hi"), empty], true, true],
      [[user("hi"), reply("Hello")], true, false],
      [[user("hi"), reply("", [{ type: "reasoning", text: "Hmm" }])], true, false],
      [[user("hi"), reply("", [tool])], true, false],
      [[user("hi")], false, false],
    ];
    for (const [messages, streaming, shown] of cases) {
      list(messages, streaming);
      expect(screen.queryAllByRole("status").some((el) => el.textContent === "Thinking…")).toBe(shown);
      cleanup();
    }
  });

  it("plays generated clips inline and leaves other links alone", () => {
    list([reply("[Clip](/api/videos/7) and [site](https://x.example/api/videos/7)")]);
    expect(document.querySelector("video")).toHaveAttribute("src", "/api/videos/7");
    expect(screen.getByRole("link", { name: "site" })).toHaveAttribute("href", "https://x.example/api/videos/7");
  });

  it("finds sources from a retried search", () => {
    const search = (id: string, results: unknown[]) => ({ type: "tool-web_search", toolCallId: id, state: "output-available", input: {}, output: { results } });
    const hit = { title: "Found", url: "https://found.example/" };
    list([reply("text", [search("1", []), search("2", [hit]), search("3", [hit])])]);
    expect(screen.getAllByRole("link", { name: "Found" })).toHaveLength(1);
  });

  it("links web sources but drops unsafe or broken ones", () => {
    const results = [
      { title: "Good", url: "https://www.news.example/a" },
      { title: "Script", url: "javascript:alert(1)" },
      { title: "Broken", url: "https://" },
    ];
    list([reply("text", [{ type: "tool-web_search", toolCallId: "t", state: "output-available", input: {}, output: { results } }])]);
    expect(screen.getByRole("link", { name: "Good" })).toHaveTextContent("news.example");
    expect(screen.queryByRole("link", { name: "Script" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Broken" })).toBeNull();
  });
});

describe("photo size", () => {
  it("shrinks to 1024 px on the long side and never enlarges", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1024, height: 768 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 768, height: 1024 });
    expect(fitWithin(640, 480)).toEqual({ width: 640, height: 480 });
    expect(fitWithin(9000, 2)).toEqual({ width: 1024, height: 1 });
  });
});

describe("spoken replies", () => {
  beforeAll(() => {
    HTMLMediaElement.prototype.play = async () => {};
    HTMLMediaElement.prototype.pause = () => {};
    URL.createObjectURL ??= () => "blob:x";
    URL.revokeObjectURL ??= () => {};
    window.speechSynthesis ??= { cancel() {} } as unknown as SpeechSynthesis;
  });

  it("use the voice from Settings, not one remembered by an older version", async () => {
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "jarvis-voice" ? "bf_emma" : null), setItem() {} });
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => ({ ok: true, blob: async () => new Blob() }) as Response);
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useVoiceOut());
    await act(() => result.current.speak("hello"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({ text: "hello" });
    vi.unstubAllGlobals();
  });
});
