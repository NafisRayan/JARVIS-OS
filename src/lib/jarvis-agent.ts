import {
  ToolLoopAgent,
  smoothStream,
  stepCountIs,
  convertToModelMessages,
  type UIMessage,
  type ToolSet,
} from "ai";
import { getChatModel } from "@/lib/ai";
import { createJarvisToolsWithMeta, type ToolContext } from "@/lib/chat-tools";
import { createHash } from "node:crypto";
import { genParams } from "@/lib/providers";
import { selectTools, toolBudget } from "@/lib/tool-router";
import { embed } from "@/lib/embeddings";
import { passphrase } from "@/lib/auth";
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
export async function buildTools(provider: Pick<Provider, "toolCapable">, ctx: ToolContext = {}): Promise<ToolSet> {
  return (await buildToolsWithMeta(provider, ctx)).tools;
}

export async function buildToolsWithMeta(
  provider: Pick<Provider, "toolCapable">,
  ctx: ToolContext = {},
): Promise<{ tools: ToolSet; gated: Set<string>; close: () => Promise<void> }> {
  if (!provider.toolCapable) return { tools: {}, gated: new Set(), close: async () => {} };
  const meta = await createJarvisToolsWithMeta(ctx);
  return { tools: ((meta.tools as ToolSet | null) ?? {}) as ToolSet, gated: meta.gated, close: meta.closeMcp };
}

/** HMAC secret that binds tool approvals to this server (forged approvals
 * replayed from client history are rejected). */
export function toolApprovalSecret(): string {
  return process.env.TOOL_APPROVAL_SECRET || createHash("sha256").update(`jarvis-approvals:${passphrase()}`).digest("base64");
}

export type AgentOptions = {
  /** Extra system instructions (project + persona). */
  extraInstructions?: string;
  toolContext?: ToolContext;
};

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
  options: AgentOptions = {},
) {
  const provider = activeProvider ?? (await getActiveProvider());
  if (!isProviderConfigured(provider)) throw new Error(PROVIDER_NOT_CONFIGURED);

  const model = await getChatModel(provider);
  const toolCtx: ToolContext = { provider: { name: provider.name, model: provider.model }, ...options.toolContext };
  const { tools: built, gated, close } = await buildToolsWithMeta(provider, toolCtx);
  const tools = Object.keys(built).length ? built : undefined;
  const now = new Date();
  const params = genParams(provider.params);

  // Small-context models get a trimmed tool list ranked against the request.
  let activeTools: string[] | undefined;
  if (tools) {
    const names = Object.keys(tools);
    const budget = toolBudget(provider.contextWindow, names.length);
    if (budget < names.length) {
      const descs = names.map((n) => ({ name: n, description: String((tools[n] as { description?: string }).description ?? "") }));
      const embedder = async (texts: string[]) => {
        const v = await embed(texts);
        if (!v) throw new Error("no embeddings");
        return v;
      };
      activeTools = await selectTools(lastUserText ?? "", descs, budget, embedder);
    }
  }
  const approvalSettings = tools && gated.size
    ? {
        toolApproval: ({ toolCall }: { toolCall: { toolName: string } }) =>
          gated.has(toolCall.toolName) ? ("user-approval" as const) : undefined,
        experimental_toolApprovalSecret: toolApprovalSecret(),
      }
    : {};
  const common = {
    ...params,
    ...(activeTools ? { activeTools } : {}),
    ...approvalSettings,
    allowSystemInMessages: true,
  };
  const extra = options.extraInstructions?.trim();
  const withExtra = (base: string) =>
    [
      base,
      extra,
      gated.size ? "When a tool call is not approved by the user, do not retry it; acknowledge and continue." : "",
    ]
      .filter(Boolean)
      .join("\n\n");

  if (mode === "research") {
    return new ToolLoopAgent({
      id: "jarvis-research",
      model,
      instructions: withExtra(buildResearchPrompt(now)),
      ...(tools ? { tools } : {}),
      ...common,
      stopWhen: stepCountIs(12),
      onEnd: () => void close(),
    });
  }

  const memories = provider.toolCapable ? await recentMemories(20, toolCtx.memoryPersonaId ?? null) : [];

  // Some models write quizzes as plain text instead of calling the tool.
  // When the user clearly asks for a quiz, force the tool call so the
  // interactive widget is guaranteed.
  const quizIntent =
    tools !== undefined && typeof lastUserText === "string" && /quiz/i.test(lastUserText);

  return new ToolLoopAgent({
    id: "jarvis",
    model,
    instructions: withExtra(
      buildSystemPrompt({
        toolCapable: provider.toolCapable,
        visionCapable: provider.visionCapable,
        now,
        memories,
      }),
    ),
    ...(tools ? { tools } : {}),
    ...common,
    stopWhen: stepCountIs(6),
    onEnd: () => void close(),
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
