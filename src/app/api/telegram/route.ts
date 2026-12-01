import { NextResponse } from "next/server";
import { createJarvisAgent } from "@/lib/jarvis-agent";
import { safeEqual } from "@/lib/auth";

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
    const agent = await createJarvisAgent(text);
    const result = await agent.generate({ prompt: text });
    const reply = result.text ?? "Sorry, I could not generate a reply.";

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
