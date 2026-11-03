import { beforeEach, describe, expect, it, vi } from "vitest";

const generateObject = vi.fn();
const generateText = vi.fn();

vi.mock("ai", () => ({
  generateObject: (...args: unknown[]) => generateObject(...args),
  generateText: (...args: unknown[]) => generateText(...args),
}));

import { generateQuiz, quizSchema } from "@/lib/tools/quiz";
import type { LanguageModel } from "ai";

const model = {} as LanguageModel;
const GOOD = {
  title: "Arc Reactor Trivia",
  questions: [
    { question: "Power source?", options: ["Arc reactor", "Battery", "Solar", "Hammer"], answerIndex: 0, explanation: "Obviously." },
  ],
};

beforeEach(() => {
  generateObject.mockReset();
  generateText.mockReset();
});

describe("quiz generator", () => {
  it("uses structured output when the provider supports it", async () => {
    generateObject.mockResolvedValue({ object: GOOD });
    const quiz = await generateQuiz("arc reactors", 5, "easy", model);
    expect(quiz.title).toBe("Arc Reactor Trivia");
    expect(quiz.questions[0].options).toHaveLength(4);
    expect(generateText).not.toHaveBeenCalled();
  });

  it("falls back to text generation and strips think-tags and fences", async () => {
    generateObject.mockRejectedValue(new Error("no structured output"));
    generateText.mockResolvedValue({
      text:
        "<think>hmm</think>```json\n" +
        JSON.stringify({ title: "Fallback", questions: [{ question: "Q?", options: ["a", "b", "c", "d"], answerIndex: 2, explanation: "because" }], extra: 1 }) +
        "\n```",
    });
    const quiz = await generateQuiz("suit", 3, "hard", model);
    expect(quiz.title).toBe("Fallback");
    expect(quiz.questions[0].answerIndex).toBe(2);
    expect(generateObject).toHaveBeenCalled();
    expect(generateText).toHaveBeenCalledTimes(1);
  });

  it("normalizes short option lists and clamps answer indices", async () => {
    generateObject.mockResolvedValue({
      object: {
        title: "",
        questions: [
          { question: "Only two options?", options: ["a", "b"], answerIndex: 9, explanation: "" },
          { question: "Five options get trimmed", options: ["1", "2", "3", "4", "5"], answerIndex: 1, explanation: "x" },
        ],
      },
    });
    const quiz = await generateQuiz("anything", 2, "easy", model);
    expect(quiz.title).toBe("anything"); // topic fills the empty title
    expect(quiz.questions[0].options).toEqual(["a", "b", "—", "—"]);
    expect(quiz.questions[0].answerIndex).toBe(3); // 9 clamps to the max
    expect(quiz.questions[1].options).toHaveLength(4);
  });

  it("clamps the requested count to 1..10", async () => {
    generateObject.mockResolvedValue({ object: { ...GOOD, questions: [GOOD.questions[0]] } });
    await generateQuiz("t", 500, "easy", model);
    expect(generateObject.mock.calls[0][0].prompt).toContain("exactly 10 questions");
    await generateQuiz("t", 0, "easy", model);
    expect(generateObject.mock.calls[1][0].prompt).toContain("exactly 5 questions"); // 0 falls back to the default of 5
  });

  it("throws when the model produces no usable questions", async () => {
    generateObject.mockRejectedValue(new Error("no structured output"));
    generateText.mockResolvedValue({
      text: '{"title":"T","questions":[]}',
    });
    await expect(generateQuiz("t", 5, "easy", model)).rejects.toThrow("no questions");
  });

  it("throws when the text fallback contains no JSON object", async () => {
    generateObject.mockRejectedValue(new Error("nope"));
    generateText.mockResolvedValue({ text: "I could not think of a quiz, sir." });
    await expect(generateQuiz("t", 5, "easy", model)).rejects.toThrow("returned no JSON");
  });

  it("exposes a zod schema requiring exactly four options", () => {
    expect(quizSchema.safeParse({ title: "t", questions: [{ question: "q", options: ["a"], answerIndex: 0, explanation: "e" }] }).success).toBe(false);
    expect(
      quizSchema.safeParse({ title: "t", questions: [{ question: "q", options: ["a", "b", "c", "d"], answerIndex: 0, explanation: "e" }] })
        .success,
    ).toBe(true);
  });
});
