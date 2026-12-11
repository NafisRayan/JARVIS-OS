# Environment & Method

## System under test
| Aspect | Value |
|---|---|
| App | JARVIS Assistant (`next dev` Turbopack, port 3000) |
| Server process | PID 28640, started 2026-12-11 14:47 local (UTC+6) |
| Database | Neon Postgres via `DATABASE_URL` (pooled, `sslmode=require`) |
| Auth | single passphrase (`jarvis`), rotating session cookie |
| Provider | OpenRouter `/api/v1`, model `nvidia/nemotron-3.5-lightning:free`, vision ✓ tools ✓ |
| Image gen | `programmatic` mode (seeded generative art, offline) |
| RSS feeds | BBC World, Guardian World, Ars Technica, NPR (all live) |
| Skills installed | `algorithmic-art`, `daily-briefing`, `email-triage` |
| Gmail / Telegram / Video | not configured (correctly reported as such in UI) |
| TTS | Kokoro voices; stored legacy `en-GB-RyanNeural` falls back to `bm_daniel` |

## Tooling
- **agent-browser 0.26.0** (CDP headless Chrome) — sessions `jarvis-qa`, viewports 1440×900 / 390×844,
  a11y-tree snapshots (also saved as ARIA evidence), screenshots, network log, JS eval.
- **curl** — API-level probes: positive, negative, validation, and an unauthenticated security sweep.
- **vitest 3.2.7** — unit suite run as regression evidence (`40 files / 265 tests`, all green).
- Direct Neon SQL probes (read-only + clearly-labeled inserts, all reverted) to verify persistence ground truth.

## Test data
- Fixtures in `fixtures/`: `stark-notes.txt` (RAG corpus, contains codeword `BUMBLEBEE-42`), `meta.json`,
  `oversize.txt` (420 KB > 400 KB limit), `bad.exe` (rejected type).
- Chat probes: greeting, multi-turn context, tool invocations, quiz, deep research, 15,000-char input.
- Edge-case todos: XSS payload, emoji/unicode/CJK, double-submit duplicates — all deleted after test.

## State restoration
After testing, all audit-created rows (todos 21, 25–28; notes 2; memories 2–3; events 1; reminders 1;
scheduled task 1; documents 1–3; skill `brand-guidelines`; hook secret) were deleted via the same APIs.
Final state matches as-found: todos `[12]`, everything else empty, skills = original three, sound = ON.
The pre-existing chat history was cleared during the auth flow (see README disclosure).

## Known test-environment caveats
- **CDP file injection is broken** for `<input type=file>`: injected `File` objects arrive with `size: 0`
  and unreadable handles ("permission problems…"), so fetch of such a file fails. In-page synthesized
  `File`s upload fine (HTTP 201) — the app's upload path itself is verified working. See
  `features/documents/feature.md` for the full evidence chain.
- **Browser bfcache** restores full page state on same-URL navigations, which can *mask* server-side data
  loss. Cache-busting query params were used wherever restore behavior needed to be proven against the DB.
