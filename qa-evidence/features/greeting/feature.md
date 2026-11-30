# Feature: Greeting

**Screens:** `screens/`

## Covered behaviors
- First load with empty history → time-aware greeting ("Good evening, sir. All systems are online.") + 3 live RSS headlines + offer to read news. `01-greeting-first-load.png`
- Headlines were live/current (election coverage from the day's feeds) — RSS integration verified.
- Followup TTS fired automatically (`POST /api/tts` 200 in dev log); followup suggestions fetched (`/api/followups` 200).
- Greeting suppressed once history exists (observed on subsequent loads after chatting).

## Edge cases
- `/api/greeting` accepts `local` timestamp + `headlines` count (query observed).
- Feed failure path covered by unit tests (`fetchFeeds` uses `Promise.allSettled`).

## Recommendation
Cache headlines briefly to avoid re-fetching on every empty-session load.
