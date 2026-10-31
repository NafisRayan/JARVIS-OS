import { generateObject, generateText } from "ai";
import { z } from "zod";
import type { LanguageModel } from "ai";

export type QuizQuestion = {
  question: string;
  options: string[]; // exactly 4
  answerIndex: number; // 0-3
  explanation: string;
};

export type Quiz = {
  title: string;
  questions: QuizQuestion[];
};

const MAX_QUESTIONS = 10;

export const quizSchema = z.object({
  title: z.string(),
  questions: z.array(
    z.object({
      question: z.string(),
      options: z.array(z.string()).length(4),
      answerIndex: z.number().min(0).max(3),
      explanation: z.string(),
    }),
  ),
});

export async function generateQuiz(
  topic: string,
  count: number,
  difficulty: string,
  model: LanguageModel,
): Promise<Quiz> {
  const n = Math.min(Math.max(Math.trunc(count) || 5, 1), MAX_QUESTIONS);
  const prompt = `Create a ${difficulty} quiz with exactly ${n} questions about: ${topic}`;

  // Preferred: AI SDK structured output (generateObject). Falls back to
  // free-form generation + JSON extraction for providers without it.
  try {
    const { object } = await generateObject({
      model,
      schema: quizSchema,
      prompt,
    });
    return normalizeQuiz(object, topic);
  } catch {
    // fall through
  }

  const { text: raw } = await generateText({
    model,
    system:
      "You are a quiz generator. Reply with ONLY raw JSON — no markdown fences, no commentary. " +
      'Shape: {"title": string, "questions": [{"question": string, "options": [string, string, string, string], "answerIndex": 0-3, "explanation": string}]}. ' +
      "Exactly 4 options per question; answerIndex is the zero-based index of the correct option; explanation teaches why the answer is right in 1-2 sentences.",
    prompt,
  });

  // qwen-style models emit <think>…</think> and markdown fences around JSON.
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```(?:json)?/gi, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Quiz generation returned no JSON.");
  let parsed: Quiz;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1)) as Quiz;
  } catch {
    throw new Error("Quiz generation returned malformed JSON.");
  }

  if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error("Quiz generation returned no questions.");
  }
  return normalizeQuiz(parsed, topic);
}

function normalizeQuiz(parsed: Quiz, topic: string): Quiz {
  const quiz: Quiz = {
    title: String(parsed.title || topic),
    questions: (Array.isArray(parsed.questions) ? parsed.questions : [])
      .slice(0, MAX_QUESTIONS)
      .map((q) => {
        const options = (q.options ?? []).map(String).slice(0, 4);
        while (options.length < 4) options.push("—");
        return {
          question: String(q.question ?? ""),
          options,
          answerIndex: Math.min(Math.max(Number(q.answerIndex) || 0, 0), 3),
          explanation: String(q.explanation ?? ""),
        };
      }),
  };
  if (!quiz.questions.length) throw new Error("Quiz generation returned no questions.");
  return quiz;
}
