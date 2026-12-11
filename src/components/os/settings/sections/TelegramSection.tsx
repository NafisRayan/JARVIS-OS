import { Card, Hint } from "../fields";

/** Telegram bridge status — display only (configured via env vars). */
export function TelegramSection({ configured }: { configured: boolean }) {
  return (
    <Card title="Telegram bridge">
      <Hint>
        Chat with JARVIS from Telegram. Free: create a bot with @BotFather, set TELEGRAM_BOT_TOKEN +
        TELEGRAM_WEBHOOK_SECRET env vars, then run{" "}
        <code className="rounded bg-os-tag px-1.5 py-0.5 font-os-mono text-[12px] break-all text-os-soft">
          node scripts/telegram-set-webhook.mjs
        </code>
        . Conversations are stateless per message (long-term memories still apply).
      </Hint>
      <p className="mt-5 flex items-center gap-2 font-os-mono text-[11px] tracking-[0.05em] text-os-soft">
        <span aria-hidden className={configured ? "size-2 rounded-full bg-os-bright" : "size-2 rounded-full bg-os-grey"} />
        STATUS: {configured ? "CONFIGURED" : "NOT CONFIGURED (ENV VARS MISSING)"}
      </p>
    </Card>
  );
}
