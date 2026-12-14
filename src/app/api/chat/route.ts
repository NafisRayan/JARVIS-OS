import type { UIMessage } from "ai";
import { z } from "zod";
import { createJarvisAgent, streamJarvisReply, stripImageParts, type AgentMode } from "@/lib/jarvis-agent";
import { getActiveProvider, isProviderConfigured, PROVIDER_NOT_CONFIGURED } from "@/lib/providers";
import { clearChat, lastClearEpoch, saveChat } from "@/lib/chatStore";
import { logUsage } from "@/lib/usage";

// Tools like sync_email_history run inside this streaming request; a 200-email
// sync can take tens of seconds. 60s is the Vercel Hobby function cap — this
// export requests the maximum rather than the 10s default.
export const maxDuration = 60;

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

  // Resolved once per request: the image stripping below, the agent's tools
  // and the usage log all follow the same profile even if the owner switches
  // providers mid-conversation.
  const provider = await getActiveProvider();
  if (!isProviderConfigured(provider)) {
    return Response.json({ error: PROVIDER_NOT_CONFIGURED }, { status: 400 });
  }

  // The zod parse validated the wire shape; the SDK's richer message type is
  // compatible with it (parts are re-parsed downstream).
  const messages = body.messages as UIMessage[];
  // Unknown/absent values fall back to chat so existing clients behave as before.
  const mode: AgentMode = body.mode === "research" ? "research" : "chat";
  // A non-vision-capable model must never see an image part: providers reject
  // the whole request, and the failed user message replays on every later
  // turn (the "image not supported" error loop). Strip for the model; keep
  // the originals for persistence so the user still sees their attachment.
  const sendable = provider.visionCapable ? messages : stripImageParts(messages);
  const lastUserText = [...(messages.at(-1)?.parts ?? [])]
    .reverse()
    .find((p) => p.type === "text");

  let agent;
  try {
    agent = await createJarvisAgent(
      typeof lastUserText?.text === "string" ? lastUserText.text : undefined,
      mode,
      provider,
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Model unavailable." },
      { status: 400 },
    );
  }

  const startedAt = Date.now();
  // Snapshot the clear epoch: if "New chat" lands while this stream runs, its
  // DELETE must win — the stream-end save below would otherwise re-insert the
  // entire pre-clear transcript.
  const startEpoch = lastClearEpoch();
  // convertToModelMessages validates parts deeply (e.g. file parts need a
  // usable URL); a malformed payload must be a 400, not an unhandled 500 —
  // and if such a part ever got persisted, every replay would otherwise brick
  // the transcript.
  let result;
  try {
    result = await streamJarvisReply(agent, sendable);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Invalid messages." },
      { status: 400 },
    );
  }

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
      // Fire-and-forget persistence of the final UI messages — skipped when a
      // transcript clear happened during this request. Failures ARE logged
      // (QA-09): a swallowed save silently loses the user's transcript.
      if (lastClearEpoch() === startEpoch)
        void saveChat(updated).catch((err: unknown) =>
          console.error("[chat] transcript save failed:", err),
        );
      // Fire-and-forget usage telemetry from the finished stream.
      void (async () => {
        try {
          const usage = await result.totalUsage;
          await logUsage({
            route: "chat",
            model: provider.model,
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
