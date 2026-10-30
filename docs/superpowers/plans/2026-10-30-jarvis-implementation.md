# JARVIS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the full JARVIS voice assistant per `docs/superpowers/specs/2026-10-30-jarvis-assistant-design.md`: chat + voice + news + notes/todos/schedule + web research + Gmail read/draft, working with any OpenAI-compatible API.

**Architecture:** Single Next.js (App Router, TS) app. API routes host the agent loop, edge-tts, greeting, and Gmail OAuth. Drizzle ORM over libsql (file DB locally, Turso in prod — see Deviation note). Capacitor wraps the deployed app for Android.

**Tech Stack:** Next.js, TypeScript, Tailwind, Drizzle + @libsql/client, msedge-tts, fast-xml-parser (RSS), duck-duck-scrape, googleapis, vitest.

**Deviation from spec:** Neon Postgres → **libsql/Turso** (still free, still Drizzle). Reason: zero-setup local dev (file DB) so the app runs immediately on the user's machine; Turso is the same driver in production. User creates no account until deploying.

**Execution mode:** User is AFK and delegated all decisions → inline execution in this session (superpowers:executing-plans), committing after each task.

---

### File map (locked)

```
src/
  db/
    schema.ts          # Drizzle tables
    index.ts           # libsql client + drizzle instance
  lib/
    auth.ts            # passphrase gate: cookie issue/verify, middleware helper
    settings.ts        # get/update settings row (single row id=1)
    openai.ts          # listModels(), streamChat() SSE parser (fetch-based)
    agent/
      prompt.ts        # JARVIS system prompt builder
      tools.ts         # tool registry: definitions + executor map
      run.ts           # agent loop: model ⇄ tools, max 5 iterations
    tools/
      notes.ts todos.ts events.ts        # DB-backed tool impls
      news.ts search.ts page.ts          # RSS, DDG, readability-ish extract
      gmail.ts                           # gmail API helpers (send-free: drafts only)
    greeting.ts        # compose greeting text (time-of-day + headlines)
  app/
    layout.tsx page.tsx                  # chat UI (client)
    settings/page.tsx                    # settings screen
    api/
      auth/route.ts                      # POST passphrase → cookie
      settings/route.ts                  # GET/PUT
      models/route.ts                    # GET → proxy /models
      chat/route.ts                      # POST → SSE stream of final answer
      tts/route.ts                       # POST {text} → audio/mpeg
      greeting/route.ts                  # GET → greeting text
      gmail/auth/route.ts                # → Google consent redirect
      gmail/callback/route.ts            # token exchange → DB
      gmail/messages/route.ts            # GET recent (used by tool + UI)
      gmail/draft/route.ts               # POST create draft
  components/
    Chat.tsx Transcript.tsx MicButton.tsx VoiceOut.tsx
middleware.ts                             # auth gate for pages+APIs (except /api/auth)
tests/                                    # vitest unit tests
capacitor.config.ts                       # added in mobile task
```

### Interfaces (locked)

- `getSettings(): Settings | null`; `Settings = { baseUrl, apiKey, model, visionCapable, toolCapable, ttsVoice, rssFeeds: string[] }` (DB row id=1; apiKey stored plaintext in DB — single-user app, documented)
- `streamChat(opts): AsyncIterable<{ delta?: string, toolCalls?: ToolCall[] }>`
- `TOOLS: ToolDef[]` (OpenAI function schema) + `execTool(name, args): Promise<string>` (results stringified back to model)
- Auth: `POST /api/auth {passphrase}` → `jarvis_session` HttpOnly cookie (HMAC of passphrase+salt); `middleware.ts` verifies; env `JARVIS_PASSPHRASE` (local default `jarvis`)
- Chat API: request `{ text, imageB64? }` → response SSE: `data: {"delta":"..."}` lines, `data: [DONE]` end

### Tasks

- [ ] **T1 Scaffold:** `create-next-app` (TS, App Router, Tailwind, src dir, no eslint-interactive), add drizzle-orm @libsql/client vitest. Push schema (settings/messages/notes/todos/events/gmail_tokens/email_cache). Commit.
- [ ] **T2 Auth:** env + `lib/auth.ts` + middleware + `/api/auth` + login screen. Verify: curl 401 without cookie, 200 with. Commit.
- [ ] **T3 Settings:** schema row, `lib/settings.ts`, GET/PUT routes, `/models` proxy route, settings page (base URL, key, model picker, vision/tool toggles, voice, feeds). Verify via curl + browser. Commit.
- [ ] **T4 Chat core:** `lib/openai.ts`, persona prompt, `/api/chat` SSE route + history persistence, Chat UI (transcript + input, no voice yet). Verify with real API if user key present, else mock-server test. Commit.
- [ ] **T5 Voice:** `/api/tts` (msedge-tts, en-GB-RyanNeural) + VoiceOut + MicButton (Web Speech API) + `/api/greeting` on load. Verify manually in browser. Commit.
- [ ] **T6 Personal tools:** notes/todos/events tool impls + registry + agent loop `lib/agent/run.ts`. Unit tests for each tool. Commit.
- [ ] **T7 Knowledge tools:** RSS (fast-xml-parser, default BBC/Guardian/Ars/NPR), DDG search, page extract. Unit tests with fixture XML. Commit.
- [ ] **T8 Gmail:** googleapis OAuth routes + token store + messages/draft routes + agent tools + "Connect Gmail" in settings. Code complete; inert without GOOGLE_CLIENT_ID/SECRET (documented). Commit.
- [ ] **T9 Capacitor:** install, config (server.url → prod URL placeholder), android platform, README build steps. Commit.
- [ ] **T10 Verify:** `vitest run` green; `next dev` up; curl every API route; browser pass (login → settings → chat → greeting → tools → TTS plays). Commit.
- [ ] **T11 README:** local run, deploy (Vercel+Turso), Google Cloud OAuth setup, model tips, security notes. Commit.

### Verification per task
Every task: `npm run build` (or `next dev` smoke) green + targeted curl/browser check + `git commit`. Final: full T10 pass.
