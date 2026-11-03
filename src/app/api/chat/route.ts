import type { UIMessage } from "ai";
import { getChatModel } from "@/lib/ai";
import { createJarvisAgent, streamJarvisReply, type AgentMode } from "@/lib/jarvis-agent";
import { getSettings } from "@/lib/settings";
import { saveChat } from "@/lib/chatStore";
import { logUsage } from "@/lib/usage";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    messages?: UIMessage[];
    visionCapable?: boolean;
    mode?: AgentMode;
  } | null;
  if (!body?.messages?.length) {
    return Response.json({ error: "messages are required" }, { status: 400 });
  }

  const settings = await getSettings();
  if (!settings.baseUrl || !settings.apiKey || !settings.model) {
    return Response.json(
      { error: "AI provider is not configured. Open Settings and add a base URL, API key and model." },
      { status: 400 },
    );
  }

  const messages = body.messages;
  // Unknown/absent values fall back to chat so existing clients behave as before.
  const mode: AgentMode = body.mode === "research" ? "research" : "chat";
  const lastUserText = [...(messages.at(-1)?.parts ?? [])]
    .reverse()
    .find((p) => p.type === "text");

  let agent;
  try {
    agent = await createJarvisAgent(
      typeof lastUserText?.text === "string" ? lastUserText.text : undefined,
      mode,
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Model unavailable." },
      { status: 400 },
    );
  }

  const startedAt = Date.now();
  const result = await streamJarvisReply(agent, messages);

  return result.toUIMessageStreamResponse({
    originalMessages: messages,
    generateMessageId: () => crypto.randomUUID(),
    // The SDK masks provider errors by default ("An error occurred."); pass the
    // real cause through so failures like OpenRouter 429s are actionable.
    onError: (error: unknown) => {
      const err = error as {
        message?: string;
        lastError?: { statusCode?: number; responseBody?: string; message?: string };
        errors?: Array<{ statusCode?: number; responseBody?: string }>;
      };
      const last = err.lastError ?? err.errors?.[err.errors.length - 1];
      let detail = last?.responseBody ?? "";
      try {
        const parsed = JSON.parse(detail);
        detail = parsed?.error?.metadata?.raw ?? parsed?.error?.message ?? detail;
      } catch {
        // not JSON — keep raw body
      }
      if (last?.statusCode === 429 || /429|rate.?limit/i.test(detail)) {
        return `The model provider is rate-limited right now: ${detail.slice(0, 180)}`;
      }
      if (last?.statusCode === 401 || /401|invalid api key/i.test(detail)) {
        return "The provider rejected the API key. Check it in Settings.";
      }
      if (/vision|image|unsupported|multimodal/i.test(detail)) {
        return "The current model rejected the image. Pick a vision-capable model in Settings.";
      }
      return [err.message, detail].filter(Boolean).join(" — ").slice(0, 300);
    },
    onEnd: ({ messages: updated }) => {
      // Fire-and-forget persistence of the final UI messages.
      void saveChat(updated).catch(() => {});
      // Fire-and-forget usage telemetry from the finished stream.
      void (async () => {
        try {
          const usage = await result.totalUsage;
          await logUsage({
            route: "chat",
            model: settings.model,
            promptTokens: usage.inputTokens ?? 0,
            completionTokens: usage.outputTokens ?? 0,
            durationMs: Date.now() - startedAt,
          });
        } catch {
          // telemetry never breaks the chat
        }
      })();
    },
  });
}
