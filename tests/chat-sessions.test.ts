import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { firstText, groupSessions, mergeHistory, quizFromMessage, toolChips, toolLabel } from "@/lib/chat-sessions";

let n = 0;
const msg = (role: "user" | "assistant", text: string): UIMessage => ({
  id: `m${n++}`,
  role,
  parts: [{ type: "text", text }],
});

function quizPart(quiz: unknown, state: "output-available" | "input-available" = "output-available"): UIMessage["parts"][number] {
  return {
    type: "tool-make_quiz",
    toolCallId: "call-1",
    state,
    input: {},
    ...(state === "output-available" ? { output: { quiz } } : {}),
  } as unknown as UIMessage["parts"][number];
}

const VALID_QUIZ = {
  title: "NestJS Medium Quiz",
  questions: [
    { question: "Which decorator defines a controller?", options: ["@Component", "@Module", "@Controller", "@Provide"], answerIndex: 2, explanation: "@Controller." },
  ],
};

describe("quizFromMessage", () => {
  it("extracts the quiz from an output-available make_quiz tool part", () => {
    const m: UIMessage = { id: "a1", role: "assistant", parts: [{ type: "text", text: "Ready!" }, quizPart(VALID_QUIZ)] };
    expect(quizFromMessage(m)?.title).toBe("NestJS Medium Quiz");
    expect(quizFromMessage(m)?.questions).toHaveLength(1);
  });

  it("returns null when no quiz part exists (text-only replies stay clean)", () => {
    const m: UIMessage = { id: "a1", role: "assistant", parts: [{ type: "text", text: "no quiz here" }] };
    expect(quizFromMessage(m)).toBeNull();
  });

  it("returns null for user messages", () => {
    expect(quizFromMessage(msg("user", "make me a quiz"))).toBeNull();
  });

  it("ignores the part while the tool is still running", () => {
    const m: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [quizPart(VALID_QUIZ, "input-available")],
    };
    expect(quizFromMessage(m)).toBeNull();
  });

  it("rejects malformed quiz payloads instead of crashing the renderer", () => {
    expect(quizFromMessage({ id: "a1", role: "assistant", parts: [quizPart({ title: "no questions" })] })).toBeNull();
    expect(quizFromMessage({ id: "a1", role: "assistant", parts: [quizPart(null)] })).toBeNull();
  });

  it("rejects malformed questions (missing fields, out-of-range answerIndex)", () => {
    const missing = { title: "t", questions: [{ question: "q", options: ["a", "b"], answerIndex: 0 }] };
    const badIndex = { title: "t", questions: [{ ...VALID_QUIZ.questions[0], answerIndex: 99 }] };
    expect(quizFromMessage({ id: "a1", role: "assistant", parts: [quizPart(missing)] })).toBeNull();
    expect(quizFromMessage({ id: "a1", role: "assistant", parts: [quizPart(badIndex)] })).toBeNull();
  });
});

describe("mergeHistory", () => {
  it("appends only unknown ids", () => {
    const history: UIMessage[] = [{ id: "a", role: "user", parts: [] }];
    const fresh: UIMessage[] = [
      { id: "a", role: "user", parts: [] },
      { id: "b", role: "assistant", parts: [] },
    ];
    expect(mergeHistory(history, fresh).map((m) => m.id)).toEqual(["a", "b"]);
  });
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
    // output-error → non-running chip ("WORKING" is the fallback label for an
    // unknown tool name). "approval-requested" is not a state this app (or the
    // AI SDK) ever produces — it stands in for any unknown state, which
    // toolChips must skip, not render.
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
