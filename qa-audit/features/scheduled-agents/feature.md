# Feature: Scheduled Agents (digest / monitor)

**Prerequisites:** provider configured; RSS feeds live; authenticated session or `x-jarvis-key`.
**Verified:** full loop live — create → due-window logic → forced-due run → report + audio + chat landing.

## Steps & results
1. **Create:** `POST /api/tasks {"name":"QA evening digest","kind":"digest","cron":"0 18 * * *",…}` → 201.
2. **Validation:** bad cron → 400; missing name → 400; unauthenticated → 401 ✓.
3. **Window logic:** cron tick at 13:14 UTC with an 18:00 cron → `ran: 0` (correctly not due).
4. **Due run:** switched cron to `* * * * *` → tick ran the task in **53s**: `{"ran":1, ok:true}` with a
   spoken-style digest containing **live BBC headlines, open todos, tomorrow's event, and the tea memory**
   (memory injection proven end-to-end). Evidence: `screens/01-os-report-in-chat.png` (report rendered in
   OS transcript).
5. **Audio:** `GET /api/tasks/1/audio` → 200, **2.2 MB WAV** (Kokoro synthesis of the report).
6. **Persistence:** report row stored with `parts IS NULL` (server-written row) → **survives client
   transcript clears** by design ✓ (DB-verified post-clear).
7. **Listing:** `GET /api/tasks` returns metadata + `hasAudio`, strips the audio blob ✓; `lastRunAt` updated.
8. **UI:** AUTOMATION section lists the agent; /basic badge count updated ("Scheduled agents 1 agents").
9. **Cleanup:** `DELETE /api/tasks/1` → 200; back to zero tasks (as-found).

## Issues
None. (LLM task failure path is unit-covered: `lastResult` records the error without blocking other tasks.)

## Recommendations
- The 53s runtime is close to the 60s Vercel Hobby cap for multi-tool digests — worth a note in the README
  (already documented for email sync; digests with large feeds could hit it too).
