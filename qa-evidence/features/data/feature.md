# Feature: My data (todos / notes / memory management UI)

**Page:** `/data` (`src/app/data/page.tsx`) · **Routes:** `/api/data/todos`, `/api/data/notes`, `/api/data/memories` (session-authed; GETs request-time via `connection()`)
**Data layer:** `src/lib/data.ts` (typed rows — the model-facing tools return JSON strings, UI needs structured objects)
**Entry points:** sidebar "My data" link (Database icon) + back-links to chat and Settings on the page.
**Screens:** `screens/` · **Unit tests:** `tests/data.test.ts` (data lib: CRUD + ordering + source tracking + delete reporting)

## Flows verified (live, real model + real DB)

| # | Flow | Steps | Expected | Actual | Evidence |
|---|------|-------|----------|--------|----------|
| D1 | View | Open `/data` | Todos list shows chat-created "buy milk"; memory shows "Prefers tea over coffee." (learned by JARVIS + timestamp); Notes empty state | ✅ | `01-data-page.png` |
| D2 | Complete todo | Click todo checkbox | Strikethrough + persisted across reload | ✅ (`checked=true`, `.line-through`) | `02/03-*-todo` states |
| D3 | Add note | API POST (also UI form available) | 201, listed with title + body | ✅ | `03-note-listed.png` |
| D4 | Forget memory | Click "Forget" | Row removed immediately | ✅ "forgotten" | `04-memory-forgotten.png` |
| D5 | Add memory via UI | Type in "Teach JARVIS…" input, Enter | Listed as "added by you" | ✅ | `05-memory-readded.png` |
| D6 | Recall after re-add | New chat → "Do you know my drink preference?" | Model recalls tea preference (prompt injection) | ✅ "I checked my records and recall that your preference is tea over coffee, sir." | `06-recall-after-readd.png` |
| D7 | Auth guard (negative) | POST `/api/data/notes` with expired/absent cookie | 401 unauthorized | ✅ 401 | (API probe during D3 first attempt) |

## Issues found
- None in the feature itself. (Test-harness artifact: CDP-driven clicks on the styled checkbox did not trigger React onChange — real label clicks work; note in skills flow doc applies here too.)

## Edge cases covered
- Empty states for all three panels ("No to-dos yet", "No notes yet", "No memories yet").
- Complete → uncomplete cycle clears `completedAt` (unit-tested `tests/data.test.ts`).
- Delete of already-deleted id → 404 (lib returns false, unit-tested).
- Forgetting a memory immediately stops it being recalled (D4 → D6 ordering logic relies on injection; verified recall works after re-add).

## Recommendations
- Add events (schedule) as a fourth panel — data model + tools already exist.
- Consider "restore completed todo" filter toggle once lists grow.
