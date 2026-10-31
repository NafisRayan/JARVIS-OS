import {
  ToolLoopAgent,
  smoothStream,
  stepCountIs,
  convertToModelMessages,
  type UIMessage,
} from "ai";
import { getChatModel } from "@/lib/ai";
import { createJarvisTools } from "@/lib/chat-tools";
import { buildSystemPrompt } from "@/lib/agent/prompt";
import { getSettings } from "@/lib/settings";

export async function createJarvisAgent(lastUserText?: string) {
  const settings = await getSettings();
  if (!settings.baseUrl || !settings.apiKey || !settings.model) {
    throw new Error(
      "AI provider is not configured. Open Settings and add a base URL, API key and model.",
    );
  }

  const model = await getChatModel();
  const tools = settings.toolCapable ? createJarvisTools() : undefined;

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
      now: new Date(),
    }),
    ...(tools ? { tools } : {}),
    stopWhen: stepCountIs(6),
    ...(tools && quizIntent
      ? { toolChoice: { type: "tool" as const, toolName: "make_quiz" } }
      : {}),
  });
}

export async function streamJarvisReply(
  agent: Awaited<ReturnType<typeof createJarvisAgent>>,
  messages: UIMessage[],
) {
  return agent.stream({
    messages: await convertToModelMessages(messages),
    // Smooth, word-chunked text: nicer TTS phrasing and steadier UI streaming.
    experimental_transform: smoothStream({ delayInMs: 30, chunking: "word" }),
  });
}
