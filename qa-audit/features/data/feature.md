# Feature: My Data (todos · notes · memories · reminders · events · history · automations)

**Prerequisites:** authenticated session.
**Surfaces:** `/os#/data` and `/basic/data` (identical data, both verified).

## CRUD matrix (all DB/API-verified)
| Entity | Add | Complete/State | Delete | Undo | Evidence |
|---|---|---|---|---|---|
| To-do | ✓ typed → ADD (button-gated disabled) | ✓ checkbox toggles | ✓ | ✓ restore + ✓ expiry | `screens/02…07-os-todo-*.png` |
| Note | ✓ title+body → ADD NOTE (gated) | n/a | ✓ | ✓ | `screens/08-os-note-added.png` |
| Memory | ✓ REMEMBER (gated) | n/a | ✓ Forget | ✓ | `screens/09-os-memory-added.png` |
| Reminder | ✓ text + datetime-local → SET REMINDER | `fired:false` stored | ✓ | ✓ | `screens/10-os-reminder-and-event-added.png` |
| Event | ✓ title + datetime-local → ADD EVENT | next-event surfaced to agent (bootstrap) | ✓ | ✓ | same |
| Chat history | — | search (0 matches at the time — see QA-09), EXPORT .MD/.JSON links | — | — | `screens/11-os-history-search-quiz.png` |
| Automations | NAME/WHEN/THEN + CREATE AUTOMATION (probe not persisted; API surface verified) | runs list region present | — | — | `screens/01-os-data-view.png` |

## Edge cases
- **XSS payload as todo** → rendered as literal text, no execution, no injected `<img>` ✓
  `screens/13-xss-todo-escaped.png`.
- **Emoji/unicode/CJK todo** (`Réunion ☕🎉 — 中文测试 🚀`) → stored + rendered correctly ✓.
- **Rapid double-submit** → **duplicate rows created** (QA-15, low): ADD lacks a pending/disable guard;
  DB showed ids 27+28 identical. `screens/14-emoji-and-duplicate-todos.png`. Cleaned up after test.
- Date/time inputs are native `datetime-local`; UTC conversion verified correct (10:00 UTC+6 → 04:00Z).

## API notes
- DELETE routes take `?id=` query param (JSON-body id returns 400 "valid id is required") — consistent but
  worth documenting in API docs.
- All data endpoints 401 when unauthenticated ✓.

## Issues
- QA-15 (low): double-submit duplicates — debounce/disable ADD while in-flight.
- Chat-history search empty during the QA-09 window (root cause above); post-window persistence verified
  working (search results now reflect saved rows).

## Recommendations
- Add pending-state guards to all ADD/SET/CREATE buttons (one shared helper).
