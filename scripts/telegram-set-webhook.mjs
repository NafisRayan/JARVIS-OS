#!/usr/bin/env node
/**
 * Register the JARVIS Telegram webhook.
 *
 * Usage:
 *   TELEGRAM_BOT_TOKEN=123:abc APP_URL=https://your-app.example.com \
 *   TELEGRAM_WEBHOOK_SECRET=some-random-string node scripts/telegram-set-webhook.mjs
 *
 * Env vars (all required):
 *   TELEGRAM_BOT_TOKEN      - bot token from @BotFather
 *   APP_URL                 - public base URL of the deployed JARVIS app
 *   TELEGRAM_WEBHOOK_SECRET - the same random string set in the app env;
 *                             Telegram sends it back in the
 *                             x-telegram-bot-api-secret-token header
 *
 * Prints the Telegram API response. Run once (re-run after changing APP_URL).
 */

const token = process.env.TELEGRAM_BOT_TOKEN;
const appUrl = process.env.APP_URL;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

const missing = [
  !token && "TELEGRAM_BOT_TOKEN",
  !appUrl && "APP_URL",
  !secret && "TELEGRAM_WEBHOOK_SECRET",
].filter(Boolean);

if (missing.length > 0) {
  console.error(
    `Missing required env vars: ${missing.join(", ")}\n` +
      "Get a bot token from @BotFather on Telegram, then run:\n" +
      "  TELEGRAM_BOT_TOKEN=<token> APP_URL=<public app url> \\\n" +
      "  TELEGRAM_WEBHOOK_SECRET=<random string> node scripts/telegram-set-webhook.mjs",
  );
  process.exit(1);
}

const url = new URL("/api/telegram", appUrl).toString();

const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ url, secret_token: secret }),
});

const body = await res.text();
console.log(`setWebhook (${res.status}):`, body);
if (!res.ok) process.exit(1);
