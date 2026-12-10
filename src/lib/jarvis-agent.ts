import {
  ToolLoopAgent,
  smoothStream,
  stepCountIs,
  convertToModelMessages,
  type UIMessage,
  type ToolSet,
} from "ai";
import { getChatModel } from "@/lib/ai";
import { createJarvisTools } from "@/lib/chat-tools";
import { buildSystemPrompt, buildResearchPrompt } from "@/lib/agent/prompt";
import { recentMemories } from "@/lib/tools/memory";
import { getSettings } from "@/lib/settings";

export type AgentMode = "chat" | "research";

/** Per-step tool choice for quiz-intent requests: force `make_quiz` until a
 * step has actually called it, then release the loop. Exported for tests. */
export function quizStepChoice(steps: Array<{ toolCalls?: Array<{ toolName: string }> }>) {
  const called = steps.some((s) => s.toolCalls?.some((t) => t.toolName === "make_quiz"));
  return called
    ? { toolChoice: "auto" as const }
    : { toolChoice: { type: "tool" as const, toolName: "make_quiz" as const } };
}

export async function createJarvisAgent(
  lastUserText?: string,
  mode: AgentMode = "chat",
) {
  const settings = await getSettings();
  if (!settings.baseUrl || !settings.apiKey || !settings.model) {
    throw new Error(
      "AI provider is not configured. Open Settings and add a base URL, API key and model.",
    );
  }

  const model = await getChatModel();
  const tools = settings.toolCapable ? await createJarvisTools() : undefined;
  const now = new Date();

  if (mode === "research") {
    return new ToolLoopAgent({
      id: "jarvis-research",
      model,
      instructions: buildResearchPrompt(now),
      ...(tools ? { tools } : {}),
      stopWhen: stepCountIs(12),
    });
  }

  const memories = settings.toolCapable ? await recentMemories(20) : [];

  // Some models write quizzes as plain text instead of calling the tool.
  // When the user clearly asks for a quiz, force the tool call so the
  // interactive widget is guaranteed.
  const quizIntent =
    tools !== undefined && typeof lastUserText === "string" && /quiz/i.test(lastUserText);

  return new ToolLoopAgent({
    id: "jarvis",
    model,
    instructions: buildSystemPrompt({
      toolCapable: settings.toolCapable,
      visionCapable: settings.visionCapable,
      now,
      memories,
    }),
    ...(tools ? { tools } : {}),
    stopWhen: stepCountIs(6),
    // Force make_quiz until a step has actually called it — a top-level
    // toolChoice would re-force it on every step (up to 6 paid generations),
    // but forcing only step 0 could let a chatty model finish quiz-less.
    ...(tools && quizIntent
      ? {
          prepareStep: ({ steps }: { steps: Array<{ toolCalls?: Array<{ toolName: string }> }> }) =>
            quizStepChoice(steps),
        }
      : {}),
  });
}

export async function streamJarvisReply<TOOLS extends ToolSet>(
  agent: ToolLoopAgent<never, TOOLS>,
  messages: UIMessage[],
) {
  return agent.stream({
    messages: await convertToModelMessages(messages),
    // Smooth, word-chunked text: nicer TTS phrasing and steadier UI streaming.
    experimental_transform: smoothStream({ delayInMs: 30, chunking: "word" }),
  });
}
