import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { groupSessions, mergeHistory, quizFromMessage } from "@/lib/chat-sessions";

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
  it("starts a session at each user turn, newest first", () => {
    const msgs: UIMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "first question" }] },
      { id: "a1", role: "assistant", parts: [{ type: "text", text: "answer" }] },
      { id: "u2", role: "user", parts: [{ type: "text", text: "second" }] },
    ];
    const sessions = groupSessions(msgs);
    expect(sessions).toHaveLength(2);
    expect(sessions[0].title).toBe("second");
    expect(sessions[1].messages).toHaveLength(2);
  });
});
