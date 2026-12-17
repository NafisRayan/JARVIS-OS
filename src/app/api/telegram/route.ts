import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import type { ModelMessage } from "ai";
import { createJarvisAgent } from "@/lib/jarvis-agent";
import { safeEqual } from "@/lib/auth";
import { db } from "@/db";
import { telegramSessions } from "@/db/schema";

const TELEGRAM_HISTORY_LIMIT = 12;

type TelegramHistoryEntry = { role: "user" | "assistant"; content: string };

/** Load this chat's saved conversation history (last 12 turns).
 * Degrades to no history when the table is missing (pre drizzle-kit push). */
export const maxDuration = 60;

async function loadTelegramHistory(chatId: string): Promise<TelegramHistoryEntry[]> {
  try {
    const [session] = await db
      .select()
      .from(telegramSessions)
      .where(eq(telegramSessions.chatId, chatId));
    if (!session || !Array.isArray(session.history)) return [];
    return session.history.filter(
      (e): e is TelegramHistoryEntry =>
        e !== null &&
        typeof e === "object" &&
        (e.role === "user" || e.role === "assistant") &&
        typeof e.content === "string",
    );
  } catch {
    return [];
  }
}

/** Persist the updated turn list, capped to the last 12 entries. Awaited (so
 * the next message sees this reply) but never allowed to fail the webhook. */
async function saveTelegramHistory(chatId: string, history: TelegramHistoryEntry[]) {
  const capped = history.slice(-TELEGRAM_HISTORY_LIMIT);
  const updatedAt = new Date();
  try {
    await db
      .insert(telegramSessions)
      .values({ chatId, history: capped, updatedAt })
      .onConflictDoUpdate({
        target: telegramSessions.chatId,
        set: { history: capped, updatedAt },
      });
  } catch {
    // Table missing or transient DB error — the reply still goes out.
  }
}

function telegramSendUrl(): string | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  return `https://api.telegram.org/bot${token}/sendMessage`;
}

export async function POST(req: Request) {
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const botTokenSet = Boolean(process.env.TELEGRAM_BOT_TOKEN);

  if (!botTokenSet || !webhookSecret) {
    return NextResponse.json(
      {
        error:
          "Telegram bridge is not configured (TELEGRAM_BOT_TOKEN / TELEGRAM_WEBHOOK_SECRET missing)",
      },
      { status: 503 },
    );
  }

  const secretHeader = req.headers.get("x-telegram-bot-api-secret-token");
  if (!(await safeEqual(secretHeader, webhookSecret))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let update: {
    message?: { text?: string; chat?: { id?: number } };
  };
  try {
    update = await req.json();
  } catch {
    return NextResponse.json({ ignored: true });
  }

  const message = update.message;
  const text = message?.text;
  const chatId = message?.chat?.id;

  // Ignore non-text updates (edits, media, callback queries, ...).
  if (typeof text !== "string" || text.length === 0 || typeof chatId !== "number") {
    return NextResponse.json({ ignored: true });
  }

  // Required chat allow-list (comma-separated numeric chat ids): the bot
  // drives the full tool agent (email, code), so anyone who finds it must
  // not get in.
  const allowed = (process.env.TELEGRAM_ALLOWED_CHAT_ID ?? "")
    .split(",")
    .map((id) => Number(id.trim()))
    .filter((id) => Number.isFinite(id) && id !== 0);
  if (allowed.length === 0) {
    return NextResponse.json({ error: "TELEGRAM_ALLOWED_CHAT_ID is required" }, { status: 503 });
  }
  if (!allowed.includes(chatId)) {
    return NextResponse.json({ error: "chat not allowed" }, { status: 403 });
  }

  try {
    // Thread the saved prior turns into the model call as proper messages so
    // the bot keeps per-chat context across messages.
    const prior: ModelMessage[] = (await loadTelegramHistory(String(chatId)))
      .slice(-TELEGRAM_HISTORY_LIMIT)
      .map((e) => ({ role: e.role, content: e.content }));
    const prompt: ModelMessage[] = [...prior, { role: "user", content: text }];

    // No approval UI in Telegram: approval-gated tools are left out.
    const agent = await createJarvisAgent(text, "chat", undefined, { toolContext: { noApprovalUi: true } });
    const result = await agent.generate({ prompt });
    const reply = result.text ?? "Sorry, I could not generate a reply.";

    await saveTelegramHistory(String(chatId), [
      ...prior.map((m) => ({
        role: m.role as "user" | "assistant",
        content: typeof m.content === "string" ? m.content : text,
      })),
      { role: "user" as const, content: text },
      { role: "assistant" as const, content: reply },
    ]);

    const url = telegramSendUrl();
    if (url) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: reply.slice(0, 4000) }),
      });
      if (!res.ok) {
        // Never log message contents; chat id only.
        console.error(
          `Telegram sendMessage failed (chat ${chatId}): status ${res.status}`,
        );
      }
    }
  } catch (err) {
    console.error(
      `Telegram bridge error (chat ${chatId}):`,
      err instanceof Error ? err.message : err,
    );
  }

  // Always 200 so Telegram does not retry indefinitely.
  return NextResponse.json({ ok: true });
}
