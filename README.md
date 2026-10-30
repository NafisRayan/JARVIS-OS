# JARVIS Assistant

A JARVIS-style voice assistant: greeting + news, notes/todos/schedule, Gmail read + drafts, web research — with a British-accented voice. Works with **any OpenAI-compatible API** (OpenAI, OpenRouter, Ollama, …). All services used are free. Single-user app.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000 and log in with the passphrase (default `jarvis`, set via `JARVIS_PASSPHRASE` in `.env.local` — **change it in production**).

## Configure an AI provider

1. Go to **Settings**.
2. Enter a base URL and API key:
   - OpenAI: `https://api.openai.com/v1`
   - OpenRouter: `https://openrouter.ai/api/v1`
   - Ollama (local, free): `http://localhost:11434/v1`
3. Click **Fetch models**, pick a model.
4. Manually toggle **vision capable** / **tool support** — most providers don't expose these via `/models`.

## Features

- **Voice in/out**: Web Speech API (mic) + edge-tts `en-GB-RyanNeural` (JARVIS-style) with browser `speechSynthesis` fallback. Mute toggle in the UI.
- **Greeting**: time-of-day greeting + live headlines (RSS) on first load.
- **Personal data**: notes, todos, calendar events — stored locally in SQLite (libsql).
- **Web**: DuckDuckGo search + page reader.
- **Gmail**: read recent emails, read a message, create drafts. The app **never sends** email — drafts land in your Gmail Drafts folder.

## Gmail setup (optional, free)

1. [Google Cloud Console](https://console.cloud.google.com) → create a project → enable the **Gmail API**.
2. Create OAuth credentials (Desktop or Web client). Scopes: `gmail.readonly`, `gmail.compose`.
3. Set env vars: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL`.
4. In the app: Settings → **Connect Gmail**.

Until configured, Gmail tools report "not configured" — everything else works.

## Deploy (free tier)

1. Create a free [Turso](https://turso.tech) database (libsql-compatible SQLite cloud):
   ```bash
   turso db create jarvis
   turso db show jarvis --url          # → TURSO_DATABASE_URL
   turso db tokens create jarvis       # → TURSO_AUTH_TOKEN
   ```
2. Deploy to [Vercel](https://vercel.com) and set env:
   - `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
   - `APP_URL=https://<your-app>.vercel.app`
   - `JARVIS_PASSPHRASE` — **must** be changed from the default.
3. Run `npx drizzle-kit push` against the Turso URL once to create tables.

## Android / iOS (Capacitor)

```bash
CAP_SERVER_URL=https://<deployed-url> npx cap add android
npx cap sync
npx cap open android   # build in Android Studio (SDK required)
```

The native app is a thin shell pointing at the deployed server (`capacitor.config.ts`, `CAP_SERVER_URL`).

## Security notes

- Single-passphrase auth gate (`src/proxy.ts`); session cookie after login.
- The AI provider API key is stored **plaintext** in the local DB — acceptable for a single-user app, documented deliberately.
- Gmail tokens stored in the `gmail_tokens` table; app is draft-only.

## Development

```bash
npx tsc --noEmit     # types
npx vitest run       # unit tests
npm run build        # production build
```

Stack: Next.js 16 (App Router, Turbopack), TypeScript, Tailwind, Drizzle ORM + libsql, edge-tts, vitest. DB is a local file (`data/jarvis.db`) in dev, Turso in prod — same schema.
