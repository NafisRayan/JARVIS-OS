import type { UIMessage } from "ai";
import { z } from "zod";
import { createJarvisAgent, streamJarvisReply, type AgentMode } from "@/lib/jarvis-agent";
import { getSettings } from "@/lib/settings";
import { clearChat, saveChat } from "@/lib/chatStore";
import { logUsage } from "@/lib/usage";

const messageSchema = z.object({
  id: z.string().optional(),
  role: z.enum(["user", "assistant", "system"]),
  parts: z.array(z.unknown()),
});

const chatBodySchema = z.object({
  messages: z.array(messageSchema).min(1),
  visionCapable: z.boolean().optional(),
  mode: z.enum(["chat", "research"]).optional(),
});

const saveBodySchema = z.object({
  messages: z.array(messageSchema),
});

export async function POST(request: Request) {
  const raw = (await request.json().catch(() => null)) as unknown;
  const parsed = chatBodySchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "messages (array of {role, parts}) is required" }, { status: 400 });
  }
  const body = parsed.data;

  const settings = await getSettings();
  if (!settings.baseUrl || !settings.apiKey || !settings.model) {
    return Response.json(
      { error: "AI provider is not configured. Open Settings and add a base URL, API key and model." },
      { status: 400 },
    );
  }

  // The zod parse validated the wire shape; the SDK's richer message type is
  // compatible with it (parts are re-parsed downstream).
  const messages = body.messages as UIMessage[];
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

/** Clear-transcript action: wipes client-written rows; server rows (scheduler
 * reports, reminders) and legacy rows survive. */
export async function DELETE() {
  await clearChat();
  return Response.json({ ok: true });
}

/** Persist a transcript directly — the clear-undo re-saves its restored
 * messages so a reload doesn't resurrect the cleared state. */
export async function PATCH(request: Request) {
  const raw = (await request.json().catch(() => null)) as unknown;
  const parsed = saveBodySchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "messages (array of {role, parts}) is required" }, { status: 400 });
  }
  await saveChat(parsed.data.messages as UIMessage[]);
  return Response.json({ ok: true });
}
