# JARVIS — Personal Voice Assistant

**Date:** 2026-10-30
**Status:** Approved design, pending implementation plan

## Overview

A cross-platform (web + Android + iOS) personal assistant with a JARVIS-style personality. Voice-first: it greets you when opened, talks about recent events, reads the news, takes notes, manages todos and schedule, reads Gmail, drafts emails for you to send, and researches questions on the web. Works with any OpenAI-compatible API (user supplies base URL + API key, app lists `/models`, user picks one). Every tool and service in the stack is free.

## Goals

- One Next.js codebase deployed to a free cloud host; Capacitor wraps it for mobile
- Voice conversation loop: listen → think (LLM + tools) → speak
- Greeting + news briefing on app open
- Gmail: read inbox, create drafts (user sends manually)
- Notes, todos, and schedule stored server-side (synced across devices)
- Web search / research via free sources
- Model-agnostic: any OpenAI-compatible endpoint, vision-capable or not, tool-capable or not

## Non-goals (v1)

- Push notifications / 24-7 proactive behavior (v2)
- Sending email autonomously (drafts only — user presses send)
- Voice cloning of Paul Bettany (legal; closest free voice used instead)
- Multi-user support
- Local/offline model support beyond "any reachable OpenAI-compatible base URL"

## Architecture

```
┌─────────────────────────────┐
│  Next.js app (Vercel free)  │
│                             │
│  Chat UI (one screen)       │
│  Settings UI                │
│  /api/chat   (agent loop)   │
│  /api/tts    (edge-tts)     │
│  /api/greeting              │
│  /api/gmail/* (OAuth+API)   │
└──────┬──────────────┬───────┘
       │              │
   ┌───┴────┐   ┌─────┴──────┐
   │ Neon   │   │ External   │
   │ Postgres│  │ - User's   │
   │ (free) │   │   OpenAI-  │
   └────────┘   │   compat API│
                │ - edge-tts │
                │ - RSS feeds│
                │ - DuckDuckGo│
                │ - Gmail API │
                └────────────┘
        ▲                    ▲
   Browser (desktop)    Capacitor (Android/iOS)
```

- **Auth:** single passphrase from an env var; session cookie issued on success. Protects API keys, Gmail tokens, and data. Without it the deployment is public.
- **Secrets:** the AI API key and Gmail tokens live server-side only (DB / env). Never sent to the client.

## Components

### 1. Chat UI
Single conversation screen: transcript, mic button, text input. Optional image attach button, shown only when the selected model is vision-capable. Settings page: AI base URL, API key, model picker (populated from `/models`), TTS voice picker, RSS feed list, Gmail connect button.

### 2. Agent core (`/api/chat`)
A tool-calling loop over the OpenAI-compatible `/chat/completions` endpoint. System prompt defines the JARVIS persona (British butler, concise, dry wit, addresses user as "sir"). Conversation history loaded from DB, trimmed to fit context.

Tools (function calling):

| Tool | Backend |
|---|---|
| `get_news` | RSS fetch + parse (user-configurable feed list) |
| `web_search` | DuckDuckGo (scraping lib, e.g. duck-duck-scrape) |
| `fetch_page` | HTTP fetch + readability text extraction |
| `add_note` / `search_notes` / `list_notes` | Postgres |
| `add_todo` / `complete_todo` / `list_todos` | Postgres |
| `add_event` / `list_events` | Postgres (date/time stored ISO, confirmed back to user) |
| `read_recent_email` / `read_email` / `create_draft` | Gmail API |

Capability handling:
- The `/models` endpoint on most providers doesn't expose capability metadata, so settings has two per-model toggles the user sets manually: "vision capable" and "tool calling"
- Model without tool-calling (toggle off): chat works, tools disabled, JARVIS says features are offline
- Model without vision (toggle off): image button hidden
- Model list fails to load: manual model-ID entry allowed

### 3. Voice
- **Text-to-speech:** `/api/tts` POSTs text, returns streamed audio from edge-tts (Microsoft neural voices, free). Default voice `en-GB-RyanNeural`. Fallback: browser `speechSynthesis`.
- **Speech-to-text:** Web Speech API in desktop browsers; `@capacitor-community/speech-recognition` inside Capacitor. Text input is always available.
- **Greeting:** on app open, client calls `/api/greeting`, which composes time-of-day greeting + top headlines, returns text, spoken via TTS. Ends by offering the news. No background server required.

### 4. Data model (Neon Postgres)

| Table | Purpose |
|---|---|
| `settings` | AI base URL, API key, selected model, TTS voice, RSS feeds (single row) |
| `messages` | Chat history (role, content, tool calls, timestamps) |
| `notes` | Title, body, timestamps |
| `todos` | Text, done flag, created/completed timestamps |
| `events` | Title, start (ISO datetime), optional notes |
| `gmail_tokens` | OAuth access/refresh tokens, expiry |
| `email_cache` | Recently fetched message metadata (id, from, subject, snippet, date) |

ORM: Drizzle (lightweight, serverless-friendly).

### 5. Gmail integration
Google Cloud OAuth (Desktop/Web app client, free). Scopes: `gmail.readonly` + `gmail.compose`. Server handles the OAuth dance; tokens stored in `gmail_tokens`; refresh on 401; on refresh failure JARVIS asks the user to reconnect. Drafts are created via `gmail.compose` — they appear in the user's Gmail Drafts folder. User approves draft content in chat before it is created.

## Data flow

1. Mic (or text) → STT text
2. `POST /api/chat` → load history → agent loop: model call → tool executions → model call… → final text
3. Final text stored in `messages`, returned to client
4. Client displays text, calls `POST /api/tts`, plays audio
5. Greeting: same flow but initiated by client on load

## Error handling

| Failure | Behavior |
|---|---|
| TTS route fails | Client falls back to browser `speechSynthesis`; text always shown |
| STT unsupported | Text input (always present) |
| AI provider error / rate limit | Friendly inline error in chat |
| Tool (RSS/search/Gmail) failure | JARVIS says what failed, continues the conversation |
| Gmail token expired | Auto-refresh; if that fails, prompt reconnect |
| Model lacks tools/vision | Feature disabled gracefully (see capability handling) |
| DB unreachable | Error screen with retry |

## Testing

- **Unit (vitest):** RSS parsing, DuckDuckGo search wrapper, readability extraction, date parsing for events, agent tool-dispatch logic
- **Manual E2E checklist per phase:** voice round-trip, greeting, each tool end-to-end, Gmail OAuth flow, TTS fallback, Capacitor build
- No heavy integration harness in v1 (single-user app)

## Tech stack (all free)

| Concern | Choice |
|---|---|
| Framework | Next.js (App Router, TypeScript) |
| Hosting | Vercel free tier |
| Database | Neon Postgres free tier + Drizzle ORM |
| TTS | edge-tts (`msedge-tts` npm) |
| STT | Web Speech API / `@capacitor-community/speech-recognition` |
| News | RSS feeds |
| Web search | duck-duck-scrape (or equivalent) |
| Email | Gmail API + Google OAuth |
| Mobile | Capacitor (Android first, iOS after) |

## Build phases (each ships working software)

1. **Skeleton:** Next.js app, auth gate, settings screen (base URL / key / `/models` picker), DB + Drizzle setup, deployed to Vercel
2. **Chat core:** `/api/chat` streaming, history persistence, JARVIS persona
3. **Voice:** STT + `/api/tts` + greeting routine
4. **Personal tools:** notes / todos / schedule
5. **Knowledge tools:** news (RSS) + web search + page reading
6. **Email:** Gmail OAuth → read → drafts
7. **Mobile:** Capacitor Android build; iOS packaging after Android is stable
