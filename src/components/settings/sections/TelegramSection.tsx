import { SectionCard } from "@/components/shared/kit";
import { Badge } from "@/components/ui/badge";

/** Telegram bridge status — display only (configured via env vars). */
export function TelegramSection({ configured }: { configured: boolean }) {
  return (
    <SectionCard
      title="Telegram bridge"
      description={
        <>
          Chat with JARVIS from Telegram. Free: create a bot with @BotFather, set TELEGRAM_BOT_TOKEN + TELEGRAM_WEBHOOK_SECRET env
          vars, then run <code className="font-mono break-all">node scripts/telegram-set-webhook.mjs</code>. Conversations are
          stateless per message (long-term memories still apply).
        </>
      }
    >
      <Badge variant={configured ? "secondary" : "outline"}>{configured ? "Configured" : "Not configured (env vars missing)"}</Badge>
    </SectionCard>
  );
}
