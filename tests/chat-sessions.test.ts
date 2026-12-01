import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { firstText, groupSessions, toolChips, toolLabel } from "@/lib/chat-sessions";
import { filterTools, groupByCategory, toolSeed, TOOLS } from "@/components/os/tools/catalog";
import { parseView } from "@/components/os/hooks/useOsView";

let n = 0;
const msg = (role: "user" | "assistant", text: string): UIMessage => ({
  id: `m${n++}`,
  role,
  parts: [{ type: "text", text }],
});

describe("groupSessions", () => {
  it("splits a flat message list into user-anchored sessions, newest first", () => {
    const sessions = groupSessions([msg("user", "hello"), msg("assistant", "hi there"), msg("user", "second question")]);
    expect(sessions).toHaveLength(2);
    expect(sessions[0].title).toBe("second question");
    expect(sessions[0].messages).toHaveLength(1);
    expect(sessions[1].title).toBe("hello");
    expect(sessions[1].messages).toHaveLength(2);
  });

  it("drops messages before the first user message", () => {
    const sessions = groupSessions([msg("assistant", "boot"), msg("user", "hey")]);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].messages).toHaveLength(1);
  });

  it("truncates titles to 60 chars", () => {
    expect(groupSessions([msg("user", "x".repeat(100))])[0].title).toHaveLength(60);
  });

  it("returns empty for empty input", () => {
    expect(groupSessions([])).toEqual([]);
  });
});

describe("firstText", () => {
  it("joins text parts and skips non-text parts", () => {
    const m = {
      id: "1",
      role: "assistant",
      parts: [{ type: "text", text: "a " }, { type: "step-start" }, { type: "text", text: "b" }],
    } as unknown as UIMessage;
    expect(firstText(m)).toBe("a  b");
  });
});

describe("toolChips", () => {
  it("labels known tools, marks running ones, skips unknown states", () => {
    const m = {
      id: "1",
      role: "assistant",
      parts: [
        { type: "tool-web_search", state: "input-available" },
        { type: "tool-get_news", state: "output-available" },
        { type: "tool-mystery", state: "output-error" },
        { type: "tool-get_weather", state: "approval-requested" },
      ],
    } as unknown as UIMessage;
    expect(toolChips(m)).toEqual([
      { label: "SEARCH", running: true },
      { label: "NEWS", running: false },
      { label: "WORKING", running: false },
    ]);
    expect(toolLabel("run_code")).toBe("CODE");
  });
});

describe("tool catalog", () => {
  it("filters by title, category and tag, case-insensitively", () => {
    expect(filterTools("gmail").map((t) => t.title)).toEqual(["GMAIL"]);
    expect(filterTools("research").length).toBeGreaterThanOrEqual(4);
    expect(filterTools("cron").map((t) => t.title)).toEqual(["SCHEDULED AGENTS"]);
    expect(filterTools("  ")).toHaveLength(TOOLS.length);
  });

  it("groups by category in catalog order", () => {
    const cats = groupByCategory(TOOLS).map(([c]) => c);
    expect(cats).toEqual(["RESEARCH", "GENERATE", "KNOWLEDGE", "LIFE", "CONNECT", "SYSTEM"]);
  });

  it("maps a tile title to its seed prompt", () => {
    expect(toolSeed("WEATHER")).toBe("What's the weather?");
    expect(toolSeed("nope")).toBe("");
  });
});

describe("parseView", () => {
  it("reads the hash, accepts legacy names, defaults to tools", () => {
    expect(parseView("#/chat")).toBe("chat");
    expect(parseView("#/data")).toBe("data");
    expect(parseView("#/settings?x=1")).toBe("settings");
    expect(parseView("#/about")).toBe("chat");
    expect(parseView("#/work")).toBe("tools");
    expect(parseView("")).toBe("tools");
    expect(parseView("#/careers")).toBe("tools");
  });
});
