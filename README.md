# JARVIS Assistant

A JARVIS-style voice assistant: greeting + news, notes/todos/schedule, Gmail read + drafts, web research — with a British-accented voice. Works with **any OpenAI-compatible API** (OpenAI, OpenRouter, Ollama, …). All services used are free. Single-user app.

## Run locally

```bash
npm install
npx drizzle-kit push   # create/update DB tables (required after pulling schema changes)
npm run dev
```

Open http://localhost:3000 and log in with the passphrase (default `jarvis`, set via `JARVIS_PASSPHRASE` in `.env.local` — **change it in production**).

Two interfaces share the same backend:

| Route | UI |
| --- | --- |
| `/os` (default, `/` redirects here) | Full-screen "OS" UI: WebGL tools grid, chat, data, settings (hash views `#/tools`, `#/chat`, `#/data`, `#/settings`) |
| `/basic` | Classic chat UI, with `/basic/settings` and `/basic/data` |

## Configure an AI provider

1. Go to **Settings** (`/os#/settings` or `/basic/settings`).
2. Enter a base URL and API key:
   - OpenAI: `https://api.openai.com/v1`
   - OpenRouter: `https://openrouter.ai/api/v1`
   - Ollama (local, free): `http://localhost:11434/v1`
3. Click **Fetch models**, pick a model.
4. Manually toggle **vision capable** / **tool support** — most providers don't expose these via `/models`.

All settings fields **save automatically** as you change them — there is no save button. Topics are grouped (model, knowledge, channels, automation, system): a sidebar on desktop, a drawer on mobile.

## Features

**Core AI**
- Chat with any OpenAI-compatible API (base URL + key + model picker via `/models` fetch)
- Time-of-day greeting with live headlines on first load (regenerated whenever the transcript is empty)
- Agent loop with tool calling — Chat mode (6 steps) and **Deep Research** mode (multi-hop search, cited sources, 12 steps)
- Quiz generator with interactive in-chat widget
- Code execution tool (`run_code` — real Node subprocess, 10s timeout, opt-in in Settings)
- Usage tracking: tokens/calls per model, 30-day aggregate in Settings
- **New chat** clears the transcript with a 6-second **Undo** in both UIs; server-side persistence is transactional and reconciles with scheduler/reminder rows (they survive clears)

**Voice**
- Voice input: Web Speech API in browsers, native `@capacitor-community/speech-recognition` in the Android app; optional Groq cloud STT fallback
- Voice output: free Edge neural TTS (Ryan/JARVIS default, 6 voices) with browser fallback; per-message read-aloud; auto-speak replies
- Sound is **on by default** and controlled by one persisted preference shared across both UIs: the `SOUND` toggle in `/os`, the speaker button in the `/basic` header, and the mute pill in voice mode all write the same setting

**Tools (13+)**
- Notes, to-dos, calendar events
- DuckDuckGo web search + page reader
- RSS news headlines (configurable feeds)
- Gmail: read inbox, read a message, create drafts (never sends)
- Google Calendar (list/search/create) + Google Tasks (list/add)
- Weather (Open-Meteo, location-based)
- Document search over uploaded files
- **Image generation**: programmatic generative art (free, offline) or your provider's OpenAI-compatible `/images/generations` endpoint (set an image model in Settings); gallery in the chat, clips served from `/api/images`
- **Video generation**: any provider exposing the OpenAI-compatible `/videos` endpoint (e.g. OpenAI `sora-2`) — set a video model in Settings; the agent creates + polls the job (5 min cap) and clips play inline in the chat, served from `/api/videos`

**Memory**
- Long-term memory: JARVIS remembers facts about you and injects them into every reply
- Semantic search with an embeddings model; keyword fallback otherwise
- Manage everything in **My data** (`/os#/data` or `/basic/data`): view/add/complete/delete todos and notes, view/add/**forget** memories — deletes show an **Undo** for a few seconds

**Skills**
- `SKILL.md` playbooks exposed as agent tools; install from any GitHub repo; per-skill enable/disable; bundled examples included

**Scheduled agents**
- Cron-scheduled **digests** (news/todos/events/notes/email briefing) and **monitors** (report only changes)
- Reports post into chat history as spoken-style messages with a playable **MP3 audio briefing**
- Web Push notification when a report lands; Vercel Cron or any external scheduler via `/api/cron`

**Security & platform**
- Single-passphrase auth gate with rotatable session cookies
- Drizzle ORM: Neon Postgres in prod, embedded PGlite locally (zero-setup dev)
- Capacitor Android shell with native speech recognition; installable PWA with offline shell
- Free-tier-only external services (TTS, search, news, weather, push, cron)

## OGAM-parity features (Dec 2026)

Everything [Off Grid AI](https://github.com/off-grid-ai/OGAM) offers (Pro tier included) is here, adapted to a single-user web assistant. On-device models are the exception: see `docs/superpowers/future/local-models.md`. Each feature works in both `/os` and `/basic`.

**Providers & chat engine**
- Multiple **provider profiles**, each with its own capabilities (vision / tools / reasoning / context window), and a quick switch in the chat header.
- **Generation sliders** (temperature, top-p, max tokens) per profile.
- **Reply stats** under every answer: tokens/s, time to first word, token count, % of context used, and which provider/model ran it.
- **Thinking blocks**: reasoning is collapsed. `<think>` output is extracted for profiles marked reasoning-capable, and it is never spoken aloud.
- **Edit**, **regenerate** with a version switcher (`‹ 2/3 ›`), and a **message queue**: what you type while a reply streams is sent next, in order.
- **Context compaction**: in long chats on small-context models, older turns are summarised before the request is sent.
- **Advice cards** when a provider fails (unreachable / bad key / rate limit / context overflow), with a one-click switch to another profile. Loading tips appear while you wait.
- **Share card**: turn any answer into a PNG. Chat list **export / delete**, swipe-to-delete on touch, keyboard shortcuts (`Ctrl+K` new chat, `Ctrl+/` focus, `Esc` stop).

**Projects & personas**
- **Projects**: their own instructions, provider, persona and knowledge base. Paste notes into a project and preview its documents.
- **Personas**: own prompt, voice and provider, and optionally **their own isolated memory**. JARVIS is the built-in default.

**Tools**
- `calculator` (exact parser, no eval), `get_current_datetime`, `get_device_info`, `read_inbox`.
- **Web search providers**: DuckDuckGo (free), Brave or Tavily with your key, falling back to DDG.
- **Tool router**: small-context models get the 12 most relevant tools, ranked by embedding.
- **MCP servers** (HTTP/SSE, OAuth supported). Their tools appear as `mcp_<server>_<tool>`.
- **Draft-then-approve**: `send_email`, `create_calendar_event`, `add_task`, `make_film` and MCP write tools wait for your **Approve** in chat. Approvals expire after 30 minutes and are HMAC-bound to the server. Telegram never gets these tools.

**Media & input**
- **Image studio**: prompt enhancement, 8 style presets, safety filter, a **gallery** with download / restyle / use in chat.
- **`make_film`**: a 2–6 scene storyboard rendered with your video model and played back to back.
- **Voice input**: Whisper model picker (tiny/base/small), 16 languages, and mic modes hold / tap / auto / **hands-free**.
- **Camera capture** and **file attachments** (PDF, code, CSV, JSON… up to 2 MB, trimmed to 25 % of the context window). Optionally save an attachment to knowledge.

**Writing (Scribe equivalent)**: an Improve / fix / shorten / lengthen / formal / casual / bullets / translate scratchpad with a word diff. Share text into JARVIS from any app through the PWA **share target** (`/share`).

**Cross-device (Mesh equivalent)**: **QR pairing** gives each device its own revocable session. The **device inbox** syncs clipboard text, links, screenshots and files, with a push to your other devices and a 24 h TTL.

**Security & system**
- Login **lockout**: 5 failures → 60 s, doubling up to 1 h.
- **API keys encrypted at rest** (AES-256-GCM).
- **Passkey unlock** (fingerprint / Windows Hello) and an **idle app lock**.
- **Diagnostics**: scrubbed logs, downloadable problem report.
- **Storage**: breakdown and orphan cleanup.
- **First-run wizard**, getting-started checklist, and an in-app **Guide** with “Ask”.

**Appearance**: **light / dark / system** theme (WCAG-AA token pairs). UI in **English, বাংলা, हिन्दी, Español, Français, Deutsch, العربية** (RTL). JARVIS replies in the chosen language.

See **DEPLOYMENT.md** for the schema push, new env vars (`JARVIS_SECRET_KEY`, `TOOL_APPROVAL_SECRET`, `APP_URL`) and Google re-consent.

## Skills

Skills are folders under `skills/<name>/` containing a `SKILL.md` — `---` frontmatter with `name` and `description`, followed by markdown instructions. Every installed skill becomes a tool the agent can call; disable individual ones in **Settings → Skills**.

- **Install from GitHub**: in the UI (Settings → Skills) or via the API: `POST /api/skills` with `{ "repo": "owner/repo", "ref": "main", "path": "SKILL.md" }`. The route fetches the raw file from `raw.githubusercontent.com`, validates the frontmatter, and files it under `skills/<frontmatter-name>/SKILL.md` (name sanitized to a `a-z0-9-` slug). Works with any public repo that follows the agentskills.io layout, e.g. `{"repo": "anthropics/skills", "path": "skills/algorithmic-art/SKILL.md"}`.
- `GET /api/skills` lists installed skills plus the disabled names from Settings.
- `DELETE /api/skills` with `{ "name": "algorithmic-art" }` removes the skill folder.

## Documents (RAG)

Upload documents in Settings (`.txt`/`.md`/`.json` up to 400 KB, `.pdf` up to 10 MB — text is extracted server-side, so scanned-image PDFs without a text layer are rejected); they are chunked, embedded, and retrieved semantically during chat, so the agent can answer from your own files. Embeddings go through the provider's OpenAI-compatible `/embeddings` endpoint — pick the **embeddings model** in Settings (default `text-embedding-3-small`; any embedding model your provider serves works).

Gmail can join the same store: ask JARVIS to sync your email (or use the agent's `sync_email_history` tool) and recent messages are indexed as `gmail-<id>` documents, so `search_documents` ("what did that email about X say") covers your inbox too. Syncing is idempotent — already-indexed mail is skipped. On Vercel Hobby the chat function is capped at 60 s, so prefer smaller sync counts there (the tool takes a `count`, 10–200).

## Google Calendar & Tasks

Alongside Gmail, you can connect Google Calendar and Tasks with the same OAuth flow (Settings → **Connect Google**). The agent can list upcoming events, create events, and read/update your task lists.

## Weather

The agent answers weather questions via Open-Meteo (free, no API key): current conditions plus a short forecast for your configured location.

## Web Push

Subscribe to notifications in Settings and JARVIS sends a Web Push when a scheduled agent posts a report — even with the tab closed (requires HTTPS).

## PWA & offline

JARVIS is an installable PWA: `public/manifest.json` (standalone display, `#0f0f0f` theme color) with an SVG icon. A service worker (`public/sw.js`) serves `/_next/static/*` and static assets cache-first and navigations network-first, so the shell keeps working without a network — when a page can't be fetched you get `offline.html` ("JARVIS is offline — reconnect to talk."). API calls (`/api/*`) are never cached. The worker registers in production only and is skipped on localhost so it never interferes with `npm run dev`.

## Scheduled agents

Scheduled agents run on a cron schedule and post a spoken-style report into chat history:

- **Morning digest** (default, `0 13 * * *` UTC = 13:00 UTC) — news from your RSS feeds, open todos, today's events, recent notes, recent Gmail (if connected).
- **Monitor** — compares your current todos/events/notes/email against your long-term memories and reports only what changed.

Manage them in **Settings → Scheduled agents**: create, enable/disable, edit cron or prompt, or **Run now**.

How it runs:

- `GET/POST /api/cron` executes every enabled task that is due (plus due reminders and webhook-eligible automation rules). It accepts a session cookie **or** the header `x-jarvis-key: <JARVIS_PASSPHRASE>` (the passphrase itself), so external cron services don't need a login.
- In production, `vercel.json` registers a Vercel Cron hitting `/api/cron` daily at 13:00 UTC (free tier: daily crons only).
- **Reliable ticks on the free tier**: the repo ships `.github/workflows/cron.yml` — enable it and set the repo secrets `JARVIS_CRON_URL` (your app's `/api/cron` URL) and `JARVIS_CRON_KEY` (your passphrase); GitHub Actions then pings every 5 minutes for free, so reminders fire on time and per-minute agent schedules actually run at per-minute cadence. Any external cron service (cron-job.org, UptimeRobot, …) with the same header works too.
- Locally, just call it yourself, e.g. `curl -H "x-jarvis-key: jarvis" http://localhost:3000/api/cron` — or use the **Run now** button in Settings.
- A task whose LLM call fails records the error in its `lastResult` without blocking other tasks.

## Gmail setup (optional, free)

1. [Google Cloud Console](https://console.cloud.google.com) → create a project → enable the **Gmail API**.
2. Create OAuth credentials (Desktop or Web client). Scopes: `gmail.readonly`, `gmail.compose`.
3. Set env vars: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL`.
4. In the app: Settings → **Connect Gmail**.

Until configured, Gmail tools report "not configured" — everything else works.

## Deploy (free tier)

1. Create a free [Neon](https://neon.tech) Postgres database and copy the **pooled** connection string:
   `postgresql://user:password@ep-xxx-pooler.<region>.aws.neon.tech/neondb?sslmode=require`
2. Deploy to [Vercel](https://vercel.com) and set env:
   - `DATABASE_URL` — the Neon pooled connection string
   - `APP_URL=https://<your-app>.vercel.app`
   - `JARVIS_PASSPHRASE` — **must** be changed from the default.
3. Run `DATABASE_URL=<neon-url> npx drizzle-kit push` once to create tables. After pulling changes that add columns/tables (e.g. video byte storage, automation runs, Telegram sessions), re-run push; videos stored in the old base64 format keep playing, and `DATABASE_URL=<neon-url> node scripts/backfill-video-bytes.mjs` moves them to bytea when you're ready.

## Android / iOS (Capacitor)

The Android project is committed (`android/`). After deploying:

```bash
CAP_SERVER_URL=https://<deployed-url> npx cap sync android
npx cap open android   # build in Android Studio (SDK required)
```

The native app is a thin shell pointing at the deployed server (`capacitor.config.ts`, `CAP_SERVER_URL`). Voice input works natively on Android via `@capacitor-community/speech-recognition`; in browsers it uses the Web Speech API. For iOS: `npx cap add ios`, then add `NSMicrophoneUsageDescription` and `NSSpeechRecognitionUsageDescription` to `Info.plist`.

## Security notes

- Single-passphrase auth gate (`src/proxy.ts`); session cookie after login. Failed login attempts are throttled (750 ms delay per miss) to keep online brute force slow.
- The AI provider API key is stored **plaintext** in the local DB — acceptable for a single-user app, documented deliberately.
- Gmail tokens stored in the `gmail_tokens` table; app is draft-only. The OAuth flow verifies a random `state` (HttpOnly cookie) so a cross-site callback can't link a foreign Google account.

## Development

```bash
npx tsc --noEmit     # types
npx vitest run       # unit tests
npm run build        # production build
```

Stack: Next.js 16 (App Router, Turbopack), TypeScript, Tailwind, Drizzle ORM + Postgres (Neon in prod, embedded PGlite locally), edge-tts, vitest.

## Telegram bridge (optional, free)

Chat with JARVIS from Telegram through a webhook route (`src/app/api/telegram/route.ts`).

### Setup

1. Create a bot: open Telegram, talk to [@BotFather](https://t.me/BotFather), send `/newbot`, follow the prompts, and copy the bot token (`123456:ABC-...`).
2. Add env vars (locally in `.env`, or in your host's dashboard):
   - `TELEGRAM_BOT_TOKEN` — the token from BotFather.
   - `TELEGRAM_WEBHOOK_SECRET` — any random string you pick; Telegram echoes it back in the `x-telegram-bot-api-secret-token` header and the route verifies it.
   - `TELEGRAM_ALLOWED_CHAT_ID` — optional, comma-separated numeric chat IDs. When set, only those chats get replies; when empty, every chat is allowed.
3. Register the webhook (needs the app to be publicly reachable):
   ```bash
   TELEGRAM_BOT_TOKEN=<token> APP_URL=<public app url> \
   TELEGRAM_WEBHOOK_SECRET=<random string> node scripts/telegram-set-webhook.mjs
   ```
4. Message your bot on Telegram — replies come from the same JARVIS agent (tools, long-term memories) as the web UI.

### Security notes

- The route rejects requests whose `x-telegram-bot-api-secret-token` does not match `TELEGRAM_WEBHOOK_SECRET` (401) and returns 503 when unconfigured.
- Use `TELEGRAM_ALLOWED_CHAT_ID` in production to restrict who can talk to your bot.
- Message contents are never logged; only chat IDs appear in error logs.
- Conversations keep per-chat context: the last 12 turns of each chat are stored (`telegram_sessions`) and threaded into the agent, so follow-ups work across messages. Long-term memories still apply, and replies longer than 4000 characters are truncated (Telegram's message limit). Run `npx drizzle-kit push` once after pulling to create the table.

## Incoming webhooks (hooks)

External systems (GitHub, Home Assistant, scripts) can push events into JARVIS's context.

Get your secret from Settings (or the API): `GET /api/hooks` (session-authenticated) returns `{ secret, events }` where `secret` is the webhook secret. If none exists yet, one is generated automatically.

Push events with the `x-hook-secret` header:

```bash
curl -X POST https://<your-app>/api/hooks/github \
  -H "Content-Type: application/json" \
  -H "x-hook-secret: <your-secret>" \
  -d '{"action": "opened", "repo": "me/repo"}'
```

The body may be a single JSON object or an array (one event per item); responses return `{"accepted": n}`. Payloads over 100 KB are rejected with 413, non-JSON bodies with 400.

Recent hook events are visible in **My data → Automations** context. Automation rules can also declare a **webhook source**: when an event with a matching `source` arrives, the rule runs immediately after the webhook response (via Next's post-response `after()`, which works on Vercel and self-hosted Node), and every execution is recorded — see **My data → Automations → Recent runs**. Note the delivery also counts as that rule's check for the next hour, so the hourly cron evaluation skips it.
