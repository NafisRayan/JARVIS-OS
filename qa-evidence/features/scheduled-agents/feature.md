# Feature: Scheduled agents (digest / monitor)

**Screens:** `screens/` · **Audio sample:** `screens/briefing.mp3` (348 KB)

## Covered behaviors
- **Create:** form (name/kind/cron/prompt) → task appears with cron + "last run never". `01-new-agent-form.png`, `02-created.png`
- **Run now:** POST `/api/tasks/1` → gather (news/todos/events/notes/gmail/memories) → LLM compose → persist `lastResult` + assistant chat-history row + audio. Took ~40s with the real model (30s client wait was insufficient — see `04-run-completed.png` mid-run, `05-run-completed.png` done: real composed digest covering politics, air quality, pending todo, tea preference).
- **Audio briefing:** `▶ Audio` button appears (`hasAudio`); `/api/tasks/1/audio` → 200 audio/mpeg 348,048 bytes; playback triggered from UI. `06/07-*.png`
- **Validation:** `cron: "bad-cron"` → 400 `invalid cron expression`; monitor kind created OK (`*/30 * * * *`).
- **Disable:** PATCH `{enabled:false}` → persisted; listing reflects state. `08-two-tasks.png`
- **Seed:** default "Morning digest" auto-seeds on first `/api/cron` hit (verified in earlier session; unit-tested).
- **Failure isolation:** a task error lands in `lastResult`, chat history untouched, other tasks unaffected (unit-tested `tests/scheduler-run.test.ts`).

## Edge cases
- Cron matcher: lists/ranges/steps/Vixie dom-dow OR — 4 unit tests.
- Web Push fired after successful run (`sendPushToAll`, fire-and-forget; 0 devices in audit).

## Issues / Recommendations
- Run-now lacks a progress indicator in the row (button gives no feedback while composing — took ~40s).
- Cron is UTC; consider showing local-time equivalent in the form.
