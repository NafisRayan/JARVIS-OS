"use client";

type Props = {
  configured: boolean;
};

/** Telegram bridge status (env-var driven; no actions from the UI). */
export function TelegramSection({ configured }: Props) {
  return (
    <>
      <h2 className="text-sm font-medium text-foreground">Telegram bridge</h2>
      <p className="text-xs text-muted">
        Chat with JARVIS from Telegram. Free: create a bot with @BotFather, set
        TELEGRAM_BOT_TOKEN + TELEGRAM_WEBHOOK_SECRET env vars, then run{" "}
        <code className="font-mono">node scripts/telegram-set-webhook.mjs</code>. Conversations are
        stateless per message (long-term memories still apply).
      </p>
      <p className="text-xs text-muted">
        Status: {configured ? "configured ✓" : "not configured (env vars missing)"}
      </p>
    </>
  );
}
