<div align="center">

# JARVIS OS

### Your own AI, on your own server, with hands.

It chats, researches, writes code, drives a real browser and runs your errands on a schedule.<br />
You choose the model. You keep the data. It asks before it does anything risky.

[![CI](https://github.com/NafisRayan/jarvis-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/NafisRayan/jarvis-assistant/actions/workflows/ci.yml)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![AI SDK 7](https://img.shields.io/badge/AI_SDK-7-black?logo=vercel)](https://ai-sdk.dev)
[![Local DB: PGlite](https://img.shields.io/badge/Local_DB-PGlite-6a4cf5)](https://pglite.dev)

**[Quick start](#quick-start)** · **[Tour](#take-the-tour)** · **[Everything it does](#everything-it-does)** · **[Deploy](#deploy-to-vercel)** · **[All screens](#every-screen)**

<img src="docs/screenshots/app/tools-grid.jpg" alt="The JARVIS tools page: a curved wall of photo tiles, one for each tool" width="100%" />

</div>

## Quick start

You need Node.js 22.12 or newer. There is no database to install: JARVIS brings its own.

```bash
git clone https://github.com/NafisRayan/jarvis-assistant.git jarvis-os
cd jarvis-os
npm install
npm run db:push
npm run dev
```

Open **http://localhost:3000**, sign in with `jarvis`, and connect a model. [Ollama](https://ollama.com) runs on your own machine for free; OpenAI, OpenRouter, Groq and any other OpenAI-compatible API work too.

> [!WARNING]
> `npm run db:push` changes whichever database `DATABASE_URL` in `.env.local` points to. On a fresh clone that is the built-in local one. If yours points to a hosted database, that is the one it will change.

## Take the tour

### Ask, and it gets on with it

"Plan my day" reads your to-dos, your calendar and what it remembers about you, then answers. The labels above each reply show which tools it used.

<img src="docs/screenshots/app/chat.jpg" alt="JARVIS planning a day from to-dos, schedule and memory" width="100%" />

<table>
<tr>
<td width="50%"><img src="docs/screenshots/app/chat-research.jpg" alt="A research answer with a comparison table and links to its sources" /><br /><b>Answers with sources.</b> Research mode searches in several steps and links the pages it used.</td>
<td width="50%"><img src="docs/screenshots/app/chat-quiz.jpg" alt="A playable quiz inside the chat" /><br /><b>More than text.</b> Ask for a quiz and play it right in the chat.</td>
</tr>
</table>

### It asks first

Sending an email, creating a calendar event or running code stops at a card like this one. Nothing happens until you press **Approve**, and an unanswered request expires after 30 minutes.

<img src="docs/screenshots/app/chat-approval.jpg" alt="An email draft waiting for approval, with Approve and Deny buttons" width="100%" />

### Give it a browser

**Agent Browser** opens real pages in Chrome or Edge while you watch. Take over at any moment to click or type, for example to sign in, then hand control back.

<img src="docs/screenshots/app/browser.jpg" alt="The browser agent answering a question with the Apollo 11 Wikipedia article open" width="100%" />

Here it was asked to submit a form. It opened the page, found the button, and stopped:

<img src="docs/screenshots/app/browser-approval.jpg" alt="The browser agent asking for approval before it clicks Submit order" width="100%" />

### Give it a codebase

**Code Studio** pairs the Pi coding agent with a terminal, a file viewer, a git diff and a live preview. Run it in an isolated [Vercel Sandbox](https://vercel.com/docs/vercel-sandbox), or directly on the computer that hosts JARVIS.

<img src="docs/screenshots/app/code-terminal.jpg" alt="Code Studio with a finished task and passing tests in the terminal" width="100%" />

| Approval mode | What the agent may do |
|---|---|
| **Safe** (default) | Edits files and runs everyday commands. Destructive ones such as `rm -rf`, `sudo` and force-push are refused. |
| **Strict** | Asks before every shell command and file edit. |
| **Auto** | Works without asking. |

> [!CAUTION]
> **Host** mode has no sandbox: commands run on your machine with your permissions. Use **Sandbox** for code you do not trust.

### It keeps your life in one place

To-dos, notes, memories, reminders, events, automations and every image it has made. Export or back it up whenever you like.

<img src="docs/screenshots/app/data.jpg" alt="The Data page with to-dos, notes, chat history and automations" width="100%" />

### It fits in your pocket

The same app on a phone. Install it from the browser, or build the Android app.

<table>
<tr>
<td width="25%"><img src="docs/screenshots/app/mobile-tools.jpg" alt="Tools on a phone" /></td>
<td width="25%"><img src="docs/screenshots/app/mobile-chat.jpg" alt="Chat on a phone" /></td>
<td width="25%"><img src="docs/screenshots/app/mobile-browser.jpg" alt="Agent Browser on a phone" /></td>
<td width="25%"><img src="docs/screenshots/app/mobile-data.jpg" alt="Data on a phone" /></td>
</tr>
</table>

## Everything it does

| | |
|---|---|
| **Models** | Several provider profiles with one-click switching, per-profile settings, visible reasoning, reply speed and context use |
| **Research** | Web search (DuckDuckGo, Brave or Tavily), page reading, news feeds, weather, multi-step research |
| **Knowledge** | Search across your PDFs, Markdown and text files, long-term memory, projects and personas |
| **Voice** | Natural spoken replies with Kokoro, dictation, hands-free mode, optional Groq transcription |
| **Create** | Images with style presets, short videos, multi-scene films, quizzes, and a writing pad that shows its changes |
| **Schedule** | Daily briefings you can listen to, monitors that report changes, reminders, push notifications |
| **Automate** | "When this, then that" rules in plain language, triggered by time or by incoming webhooks |
| **Connect** | Gmail, Google Calendar and Tasks, Telegram, remote MCP servers, and `SKILL.md` skills from GitHub |
| **Devices** | Pair a phone with a QR code, share text and links between devices, and revoke access at any time |
| **Languages** | English, বাংলা, हिन्दी, Español, Français, Deutsch, العربية |

### Security

JARVIS is built for exactly one owner.

- Sign in with a passphrase or a passkey. Repeated wrong guesses lock the door for longer each time.
- Stored API keys are encrypted with AES-256-GCM.
- Paired devices get their own revocable sign-in and cannot reach owner-only controls such as Code Studio and backups.
- In production, JARVIS refuses every sign-in until you set a passphrase.

## How it works

```mermaid
flowchart LR
  YOU["You<br/>Web · Phone · Telegram"] --> APP["Next.js 16 app<br/>Sign-in and owner checks"]
  APP --> CHAT["Chat agent<br/>AI SDK 7"]
  APP --> CODE["Code Studio<br/>Pi coding agent"]
  APP --> WEB["Agent Browser<br/>Playwright"]
  CHAT --> TOOLS["Tools<br/>Search · Files · Gmail · MCP · Media"]
  CODE --> BOX["Vercel Sandbox<br/>or your own machine"]
  WEB --> CHROME["Local Chrome or Edge<br/>or a hosted browser"]
  APP --> DB[("PGlite locally<br/>Neon Postgres in production")]
```

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/NafisRayan/jarvis-assistant&env=DATABASE_URL,JARVIS_PASSPHRASE,APP_URL&envDescription=Neon%20Postgres%20URL%2C%20a%20strong%20login%20passphrase%2C%20and%20your%20public%20app%20URL)

1. Create a [Neon](https://neon.tech) Postgres database and copy its **pooled** connection string.
2. Create the tables **before** the app goes live:
   ```bash
   DATABASE_URL="<your-neon-url>" npm run db:push
   ```
3. Press the button above and fill in the variables:

| Variable | Needed | What it is |
|---|---|---|
| `DATABASE_URL` | Yes | The pooled Neon connection string |
| `JARVIS_PASSPHRASE` | Yes | Your sign-in passphrase. Make it a strong one |
| `APP_URL` | Yes | Your public address, such as `https://your-app.vercel.app` |
| `JARVIS_SECRET_KEY` | Recommended | Encrypts stored API keys, so changing the passphrase does not lose them |
| `TOOL_APPROVAL_SECRET` | Recommended | Signs approval requests |
| `BROWSER_WS_URL` | For Agent Browser | A hosted browser, because Vercel has no local one |

Code Studio signs in to Vercel Sandbox by itself when deployed there. To use the sandbox locally, set `VERCEL_TOKEN`, `VERCEL_TEAM_ID` and `VERCEL_PROJECT_ID`.

Updating an existing installation? Read [DEPLOYMENT.md](./DEPLOYMENT.md) first: some updates need a database change.

## Connect more

<details>
<summary><strong>Google Workspace (Gmail, Calendar & Tasks)</strong></summary>

1. In [Google Cloud Console](https://console.cloud.google.com), enable the **Gmail**, **Calendar**, and **Tasks** APIs.
2. Create an OAuth 2.0 Web client and set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `APP_URL`.
3. Open **Settings → Channels** and press **Connect Gmail**.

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

## Every screen

<details>
<summary><strong>Open the full gallery</strong></summary>
<br />

<table>
<tr><td width="50%"><img src="docs/screenshots/app/login.jpg" alt="Sign in" /><br />Sign in</td><td width="50%"><img src="docs/screenshots/app/setup-wizard.jpg" alt="First-run setup" /><br />First-run setup</td></tr>
<tr><td><img src="docs/screenshots/app/tools-list.jpg" alt="Tools as a list" /><br />Tools as a list</td><td><img src="docs/screenshots/app/chat-new.jpg" alt="A new chat" /><br />A new chat</td></tr>
<tr><td><img src="docs/screenshots/app/model-picker.jpg" alt="Model picker" /><br />Model picker</td><td><img src="docs/screenshots/app/guide.jpg" alt="Built-in guide" /><br />Built-in guide</td></tr>
<tr><td><img src="docs/screenshots/app/code-files.jpg" alt="Code Studio files" /><br />Code Studio: files</td><td><img src="docs/screenshots/app/data-gallery.jpg" alt="Image gallery" /><br />Image gallery</td></tr>
<tr><td><img src="docs/screenshots/app/settings-model.jpg" alt="Model settings" /><br />Settings: model</td><td><img src="docs/screenshots/app/settings-knowledge.jpg" alt="Knowledge settings" /><br />Settings: knowledge</td></tr>
<tr><td><img src="docs/screenshots/app/settings-channels.jpg" alt="Channel settings" /><br />Settings: channels</td><td><img src="docs/screenshots/app/settings-pair.jpg" alt="Pairing a device" /><br />Pairing a device</td></tr>
<tr><td><img src="docs/screenshots/app/settings-automation.jpg" alt="Automation settings" /><br />Settings: automation</td><td><img src="docs/screenshots/app/settings-system.jpg" alt="System settings" /><br />Settings: system</td></tr>
</table>

<table>
<tr><td width="50%"><img src="docs/screenshots/app/mobile-code.jpg" width="300" alt="Code Studio on a phone" /><br />Code Studio on a phone</td><td width="50%"><img src="docs/screenshots/app/mobile-settings.jpg" width="300" alt="Settings on a phone" /><br />Settings on a phone</td></tr>
</table>

</details>

<sub>The screenshots show the real app with demo data. Replies are scripted examples, not output from the model named on screen.</sub>

## Development

```bash
npm run dev     # start the app
npm run check   # types, lint and tests
npm run build   # production build
```

Built with Next.js 16, React 19, TypeScript, Tailwind CSS 4, AI SDK 7, Drizzle ORM, Playwright, Vitest and Capacitor.

More to read: [user guide](./USER_GUIDE.md) · [deployment](./DEPLOYMENT.md) · [design system](./DESIGN.md)
