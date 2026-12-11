# QA Evidence Package — JARVIS Assistant (2026-12-11 audit)

Comprehensive end-to-end audit of every user flow, feature, screen, state, permission level, error path
and interaction combination reachable in the web UI + API. A previous audit (2026-11-04) is preserved
untouched in `../qa-evidence/`; this directory is the fresh full audit of the current build.

## Environment
- **Date:** 2026-12-11 · **Server:** local dev (`next dev`, Turbopack) at `http://localhost:3000`, started 14:47 local
- **DB:** Neon Postgres (pooler, `DATABASE_URL` in `.env.local`) · **Auth:** passphrase `jarvis`
- **Provider:** OpenRouter `https://openrouter.ai/api/v1`, model `nvidia/nemotron-3.5-lightning:free`, vision+tools on
- **Image mode:** programmatic (free/offline) · **RSS:** 4 live feeds · **TTS:** Kokoro (Daniel fallback)
- **Method:** agent-browser (CDP headless Chrome, 1440×900 + 390×844) + curl API probes + vitest
- Full detail: [env.md](env.md)

## Contents
```
qa-audit/
├── README.md            ← this file
├── env.md               ← environment, method, test accounts/data
├── report.md            ← executive summary, coverage matrix, issue register, recommendations
├── fixtures/            ← test documents used for RAG upload (txt/json/oversize/exe)
├── flows/               ← cross-cutting journeys, each: flow.md + screens/
│   ├── auth/            ← login redirect, wrong passphrase, success, logout
│   ├── navigation/      ← / redirects, hash views, pill nav, grid/list toggle
│   ├── responsive/      ← 390×844 both UIs, mobile drawer
│   ├── accessibility/   ← keyboard, focus rings, ARIA snapshots, landmarks
│   ├── error-paths/     ← unknown hash, provider errors, API error shapes
│   └── api-security/    ← unauthenticated sweep, cron key, hook secret, validation
└── features/            ← each: feature.md + screens/
    ├── chat/            ← streaming, multi-turn, actions, model picker, regenerate
    ├── greeting/        ← /basic greeting + cards; OS gap (QA-08)
    ├── new-chat/        ← transcript clear + undo (both directions, expiry)
    ├── tools/           ← agent tool loop: add/list todos, weather
    ├── memory/          ← remember via chat, forget via Data UI
    ├── research-mode/   ← deep research: multi-hop chips, citations, confidence
    ├── images/          ← programmatic image generation, gallery in chat
    ├── quiz/            ← quiz widget full loop incl. wrong-answer + results
    ├── voice/           ← TTS read-aloud, sound toggle persistence
    ├── data/            ← My Data CRUD: todos/notes/memories/events/reminders/history/automations
    ├── documents/       ← RAG upload, search, delete, limits
    ├── settings/        ← both UIs, all 5 OS sections + 11 /basic topics
    ├── skills/          ← install/disable/delete + error paths
    ├── scheduled-agents/← create, cron run, report + audio in chat
    ├── webhooks/        ← secret auth, event ingestion
    ├── push/            ← VAPID state, test endpoint
    ├── usage/           ← 30-day aggregate
    └── backup/          ← export, restore control, secrets exclusion
```

## Verdict (see report.md for detail)
All core flows work end-to-end against the live model. **Two high-severity findings** (QA-08 OS greeting
gap, QA-09 silent chat-persistence failure window) and a set of lower-severity UX/a11y issues. No
test-induced configuration changes remain — the environment was restored to its as-found state.

## Test-data impact (disclosure)
- The pre-existing chat sessions ("Make me a quiz about nestjs", "ok") were **permanently cleared** by the
  documented New-chat/undo flow during auth-flow testing (undo window expired). Everything created during
  the audit (todos, notes, memories, events, reminders, scheduled task, documents, skill) was deleted after testing.
- One webhook event row and the audit's own chat messages remain in history/DB.
