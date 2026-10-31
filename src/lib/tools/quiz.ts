import { streamChat } from "@/lib/openai";
import type { ChatMessage } from "@/lib/openai";
import type { Settings } from "@/lib/settings";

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

export async function generateQuiz(
  topic: string,
  count: number,
  difficulty: string,
  settings: Settings,
): Promise<Quiz> {
  const n = Math.min(Math.max(Math.trunc(count) || 5, 1), MAX_QUESTIONS);
  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "You are a quiz generator. Reply with ONLY raw JSON — no markdown fences, no commentary. " +
        'Shape: {"title": string, "questions": [{"question": string, "options": [string, string, string, string], "answerIndex": 0-3, "explanation": string}]}. ' +
        "Exactly 4 options per question; answerIndex is the zero-based index of the correct option; explanation teaches why the answer is right in 1-2 sentences.",
    },
    {
      role: "user",
      content: `Create a ${difficulty} quiz with exactly ${n} questions about: ${topic}`,
    },
  ];

  let raw = "";
  for await (const chunk of streamChat({
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
    messages,
  })) {
    if (chunk.delta) raw += chunk.delta;
  }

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
  parsed.questions = parsed.questions.slice(0, MAX_QUESTIONS).map((q) => {
    const options = (q.options ?? []).map(String).slice(0, 4);
    while (options.length < 4) options.push("—");
    return {
      question: String(q.question ?? ""),
      options,
      answerIndex: Math.min(Math.max(Number(q.answerIndex) || 0, 0), 3),
      explanation: String(q.explanation ?? ""),
    };
  });
  parsed.title = String(parsed.title || topic);
  return parsed;
}
