import { describe, expect, it } from "vitest";
import { groupSessions, firstText } from "@/components/phantom/phantomHelpers";
import type { UIMessage } from "ai";

const msg = (role: "user" | "assistant", text: string): UIMessage => ({
  id: Math.random().toString(36).slice(2),
  role,
  parts: [{ type: "text", text }],
});

describe("phantomHelpers.groupSessions", () => {
  it("splits a flat message list into user-anchored sessions, newest first", () => {
    const sessions = groupSessions([
      msg("user", "hello"),
      msg("assistant", "hi there"),
      msg("user", "second question"),
    ]);
    expect(sessions).toHaveLength(2);
    expect(sessions[0].title).toBe("second question");
    expect(sessions[0].messages).toHaveLength(1);
    expect(sessions[1].title).toBe("hello");
    expect(sessions[1].messages).toHaveLength(2);
  });

  it("drops messages before the first user message (lockstep with ChatClient)", () => {
    const sessions = groupSessions([msg("assistant", "boot"), msg("user", "hey")]);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].title).toBe("hey");
    expect(sessions[0].messages).toHaveLength(1);
  });

  it("truncates titles to 60 chars", () => {
    const long = "x".repeat(100);
    expect(groupSessions([msg("user", long)])[0].title).toHaveLength(60);
  });

  it("returns empty for empty input", () => {
    expect(groupSessions([])).toEqual([]);
  });
});

describe("phantomHelpers.firstText", () => {
  it("joins text parts and skips non-text parts", () => {
    const m = {
      id: "1",
      role: "assistant" as const,
      parts: [
        { type: "text" as const, text: "a " },
        { type: "step-start" as const },
        { type: "text" as const, text: "b" },
      ],
    } as unknown as UIMessage;
    expect(firstText(m)).toBe("a  b");
  });
});
