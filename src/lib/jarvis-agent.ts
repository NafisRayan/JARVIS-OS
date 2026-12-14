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
import { isImagePart } from "@/lib/chat-sessions";
import { buildSystemPrompt, buildResearchPrompt } from "@/lib/agent/prompt";
import { recentMemories } from "@/lib/tools/memory";
import { getActiveProvider, isProviderConfigured, PROVIDER_NOT_CONFIGURED, type Provider } from "@/lib/providers";

export type AgentMode = "chat" | "research";

const IMAGE_OMITTED_NOTE = "[image attachment omitted — this model cannot see images]";

/** Replace image `file` parts with a text note so the model knows an image
 * was attached but cannot see it. Sent to a NON-vision-capable model: the
 * provider would otherwise reject the whole request, and the failed user
 * message (still carrying the image) replays on every later turn — the
 * "image not supported" error loop. Non-image file parts (e.g. future PDF
 * uploads) are untouched — they don't trip vision limits. Pure. */
export function stripImageParts(messages: UIMessage[]): UIMessage[] {
  return messages.map((m) => {
    if (!m.parts.some(isImagePart)) return m;
    const parts = m.parts.filter((p) => !isImagePart(p));
    if (!parts.length) {
      return { ...m, parts: [{ type: "text" as const, text: IMAGE_OMITTED_NOTE }] };
    }
    return { ...m, parts };
  });
}

/** Tools for one request: none at all when the provider can't call tools —
 * sending a tools array to such a model gets the whole request rejected. */
export async function buildTools(provider: Pick<Provider, "toolCapable">): Promise<ToolSet> {
  return provider.toolCapable ? (((await createJarvisTools()) as ToolSet | null) ?? {}) : {};
}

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
  /** Pre-resolved active provider, so the caller's vision/tool decisions and
   * the agent use the same profile even if it is switched mid-request. */
  activeProvider?: Provider,
) {
  const provider = activeProvider ?? (await getActiveProvider());
  if (!isProviderConfigured(provider)) throw new Error(PROVIDER_NOT_CONFIGURED);

  const model = await getChatModel(provider);
  const built = await buildTools(provider);
  const tools = Object.keys(built).length ? built : undefined;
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

  const memories = provider.toolCapable ? await recentMemories(20) : [];

  // Some models write quizzes as plain text instead of calling the tool.
  // When the user clearly asks for a quiz, force the tool call so the
  // interactive widget is guaranteed.
  const quizIntent =
    tools !== undefined && typeof lastUserText === "string" && /quiz/i.test(lastUserText);

  return new ToolLoopAgent({
    id: "jarvis",
    model,
    instructions: buildSystemPrompt({
      toolCapable: provider.toolCapable,
      visionCapable: provider.visionCapable,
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
