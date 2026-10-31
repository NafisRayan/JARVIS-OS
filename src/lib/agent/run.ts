import type { ChatMessage, ToolCall } from "@/lib/openai";
import { streamChat } from "@/lib/openai";
import { execTool, getToolDefs } from "@/lib/agent/tools";
import { buildSystemPrompt } from "@/lib/agent/prompt";
import type { Settings } from "@/lib/settings";

export type QuizWidget = {
  title: string;
  questions: {
    question: string;
    options: string[];
    answerIndex: number;
    explanation: string;
  }[];
};

export type AgentEvent =
  | { type: "delta"; text: string }
  | { type: "tool"; name: string }
  | { type: "quiz"; quiz: QuizWidget }
  | { type: "done"; fullText: string }
  | { type: "error"; message: string };

export async function* runAgent(
  settings: Settings,
  history: ChatMessage[],
  userMessage: ChatMessage,
): AsyncGenerator<AgentEvent> {
  const tools = getToolDefs(settings.toolCapable);
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: buildSystemPrompt({
        toolCapable: settings.toolCapable,
        visionCapable: settings.visionCapable,
        now: new Date(),
      }),
    },
    ...history,
    userMessage,
  ];

  let spoken = "";
  const MAX_ITERATIONS = 6;

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    let assistantText = "";
    let toolCalls: ToolCall[] = [];

    for await (const chunk of streamChat({
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      messages,
      tools,
    })) {
      if (chunk.delta) {
        assistantText += chunk.delta;
        yield { type: "delta", text: chunk.delta };
      }
      if (chunk.toolCalls) toolCalls = chunk.toolCalls;
    }

    if (toolCalls.length === 0) {
      spoken += assistantText;
      yield { type: "done", fullText: spoken };
      return;
    }

    spoken += assistantText;
    messages.push({
      role: "assistant",
      content: assistantText,
      tool_calls: toolCalls,
    });

    for (const call of toolCalls) {
      yield { type: "tool", name: call.function.name };
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || "{}") as Record<string, unknown>;
      } catch {
        // leave args empty — tool will report the problem
      }
      const result = await execTool(call.function.name, args);

      const quizMarker = /^@@QUIZ@@([\s\S]+?)@@END@@/.exec(result);
      if (quizMarker) {
        try {
          yield { type: "quiz", quiz: JSON.parse(quizMarker[1]) };
        } catch {
          yield { type: "error", message: "Quiz generation failed." };
        }
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          name: call.function.name,
          content: "Quiz delivered to the user as an interactive widget. Acknowledge briefly — do NOT list the questions yourself.",
        });
        continue;
      }

      messages.push({
        role: "tool",
        tool_call_id: call.id,
        name: call.function.name,
        content: result.slice(0, 20_000),
      });
    }
  }

  yield { type: "error", message: "Stopped: too many tool iterations." };
}
