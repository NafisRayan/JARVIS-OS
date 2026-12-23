<div align="center">

# JARVIS OS

**Self-Hosted Personal AI OS & Autonomous Coding Agent**

Voice assistant · Pi Coding Studio (Vercel Sandbox) · Deep Research · MCP & Skills · RAG · Scheduled Agents · Dual UIs

[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![AI SDK 7](https://img.shields.io/badge/Vercel_AI_SDK-7-black?logo=vercel)](https://ai-sdk.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tests](https://img.shields.io/badge/Tests-366_passing-22c55e)](#development--testing)
[![Zero-Setup Local DB](https://img.shields.io/badge/Local_DB-PGlite-6366f1)](https://pglite.dev)

[Features](#features) · [Code Studio](#autonomous-code-studio-pi--vercel-sandbox) · [Architecture](#architecture) · [Quick Start](#60-second-quick-start) · [Deploy to Vercel](#deploy-to-vercel-free-tier) · [Integrations](#optional-integrations)

<br />

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/NafisRayan/jarvis-assistant&env=DATABASE_URL,JARVIS_PASSPHRASE,APP_URL&envDescription=Neon%20Postgres%20URL%2C%20a%20strong%20login%20passphrase%2C%20and%20your%20public%20app%20URL)

</div>

> **Add your hero visual:** Drop a screenshot or 15-second screen recording of `/os` and **Code Studio** into `public/preview.png` and embed it right above this line for maximum GitHub impact.

---

## Why JARVIS OS?

Most open-source AI assistants are either a thin chat wrapper or a fragile local script. **JARVIS OS** is a complete, single-user AI operating system built with **Next.js 16**, **React 19**, **Vercel AI SDK 7**, and **Drizzle ORM** — running locally with **zero external database setup** (embedded PGlite) and deploying cleanly to **Vercel + Neon** on the free tier.

### Features

- **Autonomous Code Studio (Pi + Vercel Sandbox):** Dedicated coding mode powered by `@ai-sdk/harness-pi` and persistent `@vercel/sandbox` microVMs. Create/switch workspaces, stream live agent reasoning and tool calls, run terminal commands, inspect files and color-coded git diffs, expose live preview URLs, and control tool approvals (`Safe` / `Auto` / `Strict`).
- **Dual Responsive Interfaces:**
  - `/os` *(default)* — Full-screen monochrome OS shell with a WebGL tools grid, chat, Code Studio (`#/code`), My Data (`#/data`), and Settings (`#/settings`).
  - `/basic` — Classic sidebar chat interface with `/basic/code`, `/basic/data`, and `/basic/settings`.
  - Dynamically responsive across 320px phones, tablets, desktops, PWA install, and Capacitor Android/iOS.
- **Any Model, Zero Vendor Lock-In:** Connect any OpenAI-compatible API (**OpenAI**, **OpenRouter**, **Ollama**, **Groq**, or custom endpoints). Manage multiple provider profiles with quick-switch, per-profile generation parameters, reasoning/thinking blocks, reply stats (tokens/s, TTFT, context %), and automatic context compaction.
- **Tools, Deep Research, MCP & Skills:**
  - Built-in tools for web search (DuckDuckGo, Brave, Tavily), page reading, weather, RSS news, notes/todos/reminders, calculator, and sandboxed code execution.
  - **Deep Research mode** (multi-hop search with cited sources).
  - **Google Workspace** (Gmail read/draft/RAG sync, Calendar, Tasks).
  - **RAG Knowledge Base** over uploaded PDFs, Markdown, JSON, and synced emails.
  - **Remote MCP servers** (HTTP/SSE + OAuth) and **GitHub `SKILL.md` playbooks** installed directly from any public repo.
  - **Draft-then-approve** with 30-minute HMAC-signed approvals for sensitive actions (`send_email`, `create_calendar_event`, `run_code`, MCP write tools).
- **Voice, Media & Writing Studio:**
  - Neural TTS (free Edge TTS + local Kokoro worker), Web Speech / Capacitor native speech recognition, optional Groq Whisper STT, and hands-free voice mode.
  - **Image Studio** (prompt enhancement, style presets, gallery) and **Video / Storyboard generation** (`make_film`).
  - **Writing Scratchpad** with word diffs and PWA Share Target (`/share`).
- **Always-On Automations & Channels:**
  - Scheduled **Digests** (with playable audio briefings) and **Monitors** via `/api/cron` + Web Push notifications.
  - **Telegram Bot bridge** with per-chat memory (`telegram_sessions`).
  - **Incoming Webhooks** (`/api/hooks`) to trigger automation rules from GitHub, Home Assistant, or custom scripts.
  - **Cross-Device Mesh** with QR pairing and a 24h synced device inbox.
- **Security-First Single-User Architecture:**
  - Passphrase auth with progressive lockout + **Passkeys (WebAuthn)** + idle app lock.
  - **AES-256-GCM encryption at rest** for stored provider API keys.
  - Owner-only guards on admin, secret, backup, and Code Studio endpoints (paired devices cannot escalate).

---

## Architecture

```mermaid
flowchart TB
  UI["Next.js 16 Dual UI<br/>/os (WebGL OS) · /basic (Classic) · PWA / Capacitor"] --> API["API Layer (Route Auth + Owner Guards)"]
  API --> CHAT["AI SDK 7 Orchestrator<br/>Chat · Deep Research · Streaming · Approvals"]
  API --> CODE["Standalone Pi Coding Engine<br/>@ai-sdk/harness-pi + Checkpoint Resume"]
  CHAT --> TOOLS["Tools & Integrations<br/>RAG · Gmail/Calendar · MCP · Skills · Media"]
  CODE --> SB["Vercel Sandbox (Linux microVM)<br/>Persistent FS · Terminal · Git Diff · Preview URLs"]
  CHAT --> DB["Drizzle ORM<br/>PGlite (Local) · Neon Postgres (Prod)"]
  CODE --> DB
```

---

## 60-Second Quick Start

No Postgres install or Docker container required locally — JARVIS OS boots with embedded **PGlite** automatically.

```bash
git clone https://github.com/NafisRayan/jarvis-assistant.git jarvis-os
cd jarvis-os
npm install
npm run db:push
npm run dev
```

1. Open **http://localhost:3000** and sign in with the default local passphrase `jarvis` (set `JARVIS_PASSPHRASE` in `.env.local` — **required in production**).
2. Open **Settings** (`/os#/settings` or `/basic/settings`) and add any provider profile:
   - **OpenAI:** `https://api.openai.com/v1`
   - **OpenRouter:** `https://openrouter.ai/api/v1`
   - **Ollama (local, free):** `http://localhost:11434/v1`
3. Click **Fetch models**, choose your model, and start chatting or open **Code** (`/os#/code` or `/basic/code`).

---

## Autonomous Code Studio (Pi + Vercel Sandbox)

Code Studio runs Pi's agent loop in your Next.js server process while executing file edits, `npm`/`git`/test commands, and dev servers inside an isolated **Vercel Sandbox** Linux microVM:

- **On Vercel:** Authenticates automatically via Vercel OIDC — zero extra keys required.
- **Local development:** Add `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, and `VERCEL_PROJECT_ID` to `.env.local`. Without these, the rest of JARVIS OS runs normally and Code Studio displays a clear configuration status banner.
- **Persistent sessions:** Workspace metadata, sandbox names/snapshots, conversation history, and `HarnessAgent` checkpoints are persisted in Postgres (`coding_workspaces`, `coding_messages`).
- **Safety tiers:** Choose **Safe** (auto-approves edits and routine commands while denying destructive commands like `rm -rf`, `sudo`, force-push), **Auto** (unrestricted), or **Strict** (requires approval for bash and file edits).

---

## Deploy to Vercel (Free Tier)

1. Create a free [Neon](https://neon.tech) Postgres database and copy the **pooled** connection string.
2. Click **Deploy with Vercel** above (or import the repo in Vercel) and set:
   - `DATABASE_URL` — Neon pooled Postgres URL
   - `JARVIS_PASSPHRASE` — strong login passphrase (app fails closed in production if unset)
   - `APP_URL` — your deployed URL (`https://your-app.vercel.app`)
   - *(Recommended)* `JARVIS_SECRET_KEY` (AES-256-GCM key encryption) and `TOOL_APPROVAL_SECRET` (HMAC tool approvals)
3. Push the schema once:
   ```bash
   DATABASE_URL="<your-neon-url>" npm run db:push
   ```

See [`DEPLOYMENT.md`](./DEPLOYMENT.md) for the full production checklist.

---

## Optional Integrations

<details>
<summary><strong>Google Workspace (Gmail, Calendar & Tasks)</strong></summary>

1. In [Google Cloud Console](https://console.cloud.google.com), enable the **Gmail**, **Calendar**, and **Tasks** APIs.
2. Create an OAuth 2.0 Web client and set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `APP_URL`.
3. Open **Settings → Connect Google** inside the app.

</details>

<details>
<summary><strong>Telegram Bot Bridge</strong></summary>

1. Create a bot with [@BotFather](https://t.me/BotFather) and set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, and (recommended) `TELEGRAM_ALLOWED_CHAT_ID`.
2. Register the webhook:
   ```bash
   TELEGRAM_BOT_TOKEN=<token> APP_URL=<public-url> \
   TELEGRAM_WEBHOOK_SECRET=<secret> node scripts/telegram-set-webhook.mjs
   ```

</details>

<details>
<summary><strong>Scheduled Agents & Free 5-Minute Cron</strong></summary>

- `GET/POST /api/cron` runs due digests, monitors, and reminders using `Authorization: Bearer <CRON_SECRET>` (or `x-jarvis-key: <CRON_SECRET>`); a session cookie works for `POST` only. The login passphrase is not accepted. Set `CRON_SECRET` on the app.
- `vercel.json` schedules a daily cron on Hobby; enable `.github/workflows/cron.yml` with `JARVIS_CRON_URL` and `JARVIS_CRON_KEY` secrets for free 5-minute ticks.

</details>

<details>
<summary><strong>Android & iOS (Capacitor)</strong></summary>

```bash
CAP_SERVER_URL=https://<your-deployed-url> npx cap sync android
npx cap open android
```

Uses `@capacitor-community/speech-recognition` for native voice input on Android. For iOS, run `npx cap add ios` and add microphone/speech usage descriptions to `Info.plist`.

</details>

---

## Development & Testing

```bash
npm run typecheck   # Next.js typegen + tsc --noEmit
npm run lint        # ESLint across src/ and tests/
npm test            # Vitest suite (50 files, 366 tests)
npm run build       # Production Next.js 16 Turbopack build
```

**Tech Stack:** Next.js 16 (App Router, Turbopack, Cache Components) · React 19 · TypeScript 5 · Tailwind CSS v4 · Vercel AI SDK 7 · `@ai-sdk/harness-pi` · `@vercel/sandbox` · Drizzle ORM · Postgres (Neon / PGlite) · Vitest · Capacitor.
