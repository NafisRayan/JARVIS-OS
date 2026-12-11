# Feature: New Chat & Undo

**Prerequisites:** non-empty transcript.
**Surfaces:** both UIs (OS "NEW SESSION", /basic "New chat").

## Verified behaviors
1. **Clear:** clicking NEW SESSION fires `DELETE /api/chat` (network-verified), wipes the transcript and
   shows a **"TRANSCRIPT CLEARED — UNDO"** status pill. `../../features/new-chat/screens/01-os-transcript-cleared-undo.png`.
2. **Undo restore:** clicking UNDO within the window re-persists via `PATCH /api/chat` and restores the
   full transcript (eval-verified: articles restored = 2). `screens/02-os-undo-restored-transcript.png`.
3. **Undo expiry:** waiting past the ~6s window removes the pill; the deletion becomes permanent
   (DB-verified: rows gone). `../data/screens/07-os-todo-deleted-expired.png` shows the data-view analogue.
4. **Server rows survive clears:** the scheduled-agent report row (`parts IS NULL`) remains in history
   after client-driven clears — verified in DB (`id 1599` present post-clear).
5. **Race guard:** route snapshots a clear epoch and skips late saves of pre-clear streams
   (`lastClearEpoch() === startEpoch`); comment-documented and code-verified.

## Issues
- None functionally. (QA-09 concerns the save path adjacent to this flow.)
- UX note: the 6-second undo window is short for the *permanence* of the action; consider 10s or a confirm.

## Data-impact disclosure
The pre-existing sessions were cleared permanently during auth-flow testing when the undo window expired
(the behavior under test). See package README.
