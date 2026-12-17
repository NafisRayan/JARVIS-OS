import { after } from "next/server";
import { generateText, type UIMessage } from "ai";
import { requireSession, unauthorized } from "@/lib/route-auth";
import { z } from "zod";
import { createJarvisAgent, streamJarvisReply, stripImageParts, type AgentMode } from "@/lib/jarvis-agent";
import { getActiveProvider, getProvider, isProviderConfigured, listProviders, PROVIDER_NOT_CONFIGURED } from "@/lib/providers";
import { getConversationContext } from "@/lib/projects";
import { compactIfNeeded } from "@/lib/compaction";
import { computeMeta } from "@/lib/gen-meta";
import { adviceFor, classifyProviderError } from "@/lib/advice";
import { getChatModel } from "@/lib/ai";
import { getSettings } from "@/lib/settings";
import { replyLanguageInstruction } from "@/lib/i18n/reply-language";
import { collectTrustedIssuances, expireStaleApprovals, hasApprovalRequests, toolApprovalSecret } from "@/lib/approvals";
import { clearChat, lastClearEpoch, loadChat, saveChat } from "@/lib/chatStore";
import { logUsage } from "@/lib/usage";

// Tools like sync_email_history run inside this streaming request; a 200-email
// sync can take tens of seconds. 60s is the Vercel Hobby function cap — this
// export requests the maximum rather than the 10s default.
export const maxDuration = 60;

const messageSchema = z.object({
  id: z.string().optional(),
  // Clients may only send user/assistant turns; system instructions are server-owned.
  role: z.enum(["user", "assistant"]),
  parts: z.array(z.unknown()),
  // Preserve server-stamped metadata (createdAt for approval expiry, gen stats, persona/project).
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const chatBodySchema = z.object({
  messages: z.array(messageSchema).min(1),
  visionCapable: z.boolean().optional(),
  mode: z.enum(["chat", "research"]).optional(),
  projectId: z.number().int().nullable().optional(),
  personaId: z.number().int().nullable().optional(),
  clientDevice: z
    .object({
      userAgent: z.string().max(400).optional(),
      screen: z.string().max(40).optional(),
      language: z.string().max(20).optional(),
      battery: z.number().min(0).max(1).optional(),
      online: z.boolean().optional(),
    })
    .optional(),
  // Ids the client's view holds across bootstrap + live merges. Bounds the
  // transcript reconcile so a save from one open session can never delete
  // rows belonging to sessions the client isn't viewing.
  knownIds: z.array(z.string()).max(5000).optional(),
});

const saveBodySchema = z.object({
  messages: z.array(messageSchema),
  knownIds: z.array(z.string()).max(5000).optional(),
});

export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const raw = (await request.json().catch(() => null)) as unknown;
  const parsed = chatBodySchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "messages (array of {role, parts}) is required" }, { status: 400 });
  }
  const body = parsed.data;

  // Resolved once per request: the image stripping below, the agent's tools
  // and the usage log all follow the same profile even if the owner switches
  // providers mid-conversation.
  // Project/persona context may pin a different provider profile.
  const ctx = await getConversationContext(body.projectId ?? null, body.personaId ?? null);
  const pinned = ctx.providerId ? await getProvider(ctx.providerId) : null;
  const provider = pinned && isProviderConfigured(pinned) ? pinned : await getActiveProvider();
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
  // Approvals older than 30 min are turned into denials server-side, so a
  // stale card (reload, old tab) can never execute — and a client-history
  // replay with forged-fresh timestamps fails too: the TTL runs on the
  // issuance time the server itself signed when it persisted the approval
  // (S1), never on client-supplied metadata. Missing/unknown stamps
  // (replayed or pre-stamping approvals) are denied as well.
  const now = Date.now();
  const trustedIssuedAt = hasApprovalRequests(messages)
    ? collectTrustedIssuances(await loadChat().catch(() => []), toolApprovalSecret(), now)
    : undefined;
  const fresh = expireStaleApprovals(messages, { trustedIssuedAt, now });
  const stripped = provider.visionCapable ? fresh : stripImageParts(fresh);
  // Long chats on small-context models: summarise older turns before the
  // request instead of failing with the provider's context-length 400.
  let sendable = stripped;
  try {
    sendable = await compactIfNeeded(stripped, provider.contextWindow, async (older) => {
      const transcript = older
        .map((m) => `${m.role}: ${m.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ")}`)
        .join("\n")
        .slice(0, 60_000);
      const { text } = await generateText({
        model: await getChatModel(provider),
        system: "Summarise this conversation so far in under 200 words. Keep names, decisions, facts and open questions.",
        prompt: transcript,
        maxOutputTokens: 600,
      });
      return text;
    });
  } catch (err) {
    console.warn("[chat] compaction failed, sending full history:", err instanceof Error ? err.message : err);
  }
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const lastUserText = [...(lastUser?.parts ?? [])]
    .reverse()
    .find((p): p is { type: "text"; text: string } => p.type === "text" && !p.text.startsWith("[Attached: "));

  let agent;
  try {
    agent = await createJarvisAgent(
      typeof lastUserText?.text === "string" ? lastUserText.text : undefined,
      mode,
      provider,
      {
        extraInstructions: [ctx.systemPrompt, replyLanguageInstruction((await getSettings()).uiLanguage)].filter(Boolean).join("\n\n"),
        toolContext: {
          memoryPersonaId: ctx.memoryPersonaId,
          projectId: ctx.projectId,
          clientDevice: body.clientDevice,
        },
      },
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
    const kind = classifyProviderError(err);
    if (kind !== "unknown") {
      const others = (await listProviders()).filter((p) => p.id !== provider.id).map((p) => ({ id: p.id, name: p.name }));
      const advice = adviceFor(kind, provider, others);
      return Response.json({ error: advice.title, advice }, { status: kind === "unreachable" ? 502 : 400 });
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Invalid messages." },
      { status: 400 },
    );
  }

  let firstTokenAt: number | undefined;
  return result.toUIMessageStreamResponse({
    originalMessages: messages,
    // Per-reply stats (tok/s, first word, % context, where it ran) + the
    // persona/project the reply came from, persisted with the message.
    messageMetadata: ({ part }) => {
      if (firstTokenAt === undefined && (part.type === "text-delta" || part.type === "reasoning-delta")) firstTokenAt = Date.now();
      if (part.type === "start") {
        return { projectId: ctx.projectId, personaId: ctx.personaId, personaName: ctx.personaName, createdAt: Date.now() };
      }
      if (part.type === "finish") {
        return {
          projectId: ctx.projectId,
          personaId: ctx.personaId,
          personaName: ctx.personaName,
          createdAt: startedAt,
          gen: computeMeta({
            startMs: startedAt,
            firstTokenMs: firstTokenAt,
            endMs: Date.now(),
            inputTokens: part.totalUsage?.inputTokens,
            outputTokens: part.totalUsage?.outputTokens,
            contextWindow: provider.contextWindow,
            providerName: provider.name,
            model: provider.model,
          }),
        };
      }
      return undefined;
    },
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
      // Run post-stream persistence inside Next.js after() so Vercel serverless
      // does not freeze the function before DB writes commit (QA-09).
      const persist = async () => {
        if (lastClearEpoch() === startEpoch) {
          await saveChat(updated, body.knownIds).catch((err: unknown) =>
            console.error("[chat] transcript save failed:", err),
          );
        }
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
      };
      try {
        after(persist);
      } catch {
        // Outside a Next.js request scope (e.g. unit tests)
        void persist();
      }
    },
  });
}

/** Clear-transcript action: wipes client-written rows; server rows (scheduler
 * reports, reminders) and legacy rows survive. */
export async function DELETE() {
  if (!(await requireSession())) return unauthorized();
  await clearChat();
  return Response.json({ ok: true });
}

/** Persist a transcript directly — the clear-undo re-saves its restored
 * messages so a reload doesn't resurrect the cleared state. */
export async function PATCH(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const raw = (await request.json().catch(() => null)) as unknown;
  const parsed = saveBodySchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "messages (array of {role, parts}) is required" }, { status: 400 });
  }
  await saveChat(parsed.data.messages as UIMessage[], parsed.data.knownIds);
  return Response.json({ ok: true });
}
