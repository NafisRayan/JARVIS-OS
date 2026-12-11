# Feature: Chat

**Prerequisites:** configured provider (OpenRouter free model live during audit), authenticated session.
**Surfaces:** `/os#/chat`, `/basic`.

## Verified behaviors
| Behavior | Result | Evidence |
|---|---|---|
| Send → streamed reply (real model) | ✓ | `screens/02…03-os-*.png` |
| Multi-turn context (quotes first message correctly) | ✓ | `screens/04-os-multiturn-context.png` |
| Markdown rendering (bold, quotes) in transcript | ✓ | same |
| Session auto-added to RECENT, restorable | ✓ | `screens/01…03` |
| Message actions COPY / REGENERATE / READ ALOUD | ✓ (TTS `POST /api/tts` → 200) | `screens/05…06`, `../voice/screens/01` |
| Tool chips above replies (TODO/TODOS/WEATHER/DOCS/…) | ✓ (prior QA-7 fixed) | `../tools/screens/02`, `04` |
| Model picker: live list, search, selected state, Esc | ✓ | `screens/07…09` |
| Deep Research mode radio + run | ✓ | `../research-mode/` |
| 15,000-char input accepted, send enabled (no char counter — minor) | ✓ | `screens/14-os-long-input-accepted.png` |
| Provider-not-configured 400 guard (route code) | ✓ code-verified | `src/app/api/chat/route.ts` |

## /basic parity
- Same history (shared backend ✓): `screens/12-basic-chat-view.png`.
- Extra actions vs OS: Good/Bad response, Edit message, Share conversation, Add photos.
- Share uses `navigator.share` with clipboard fallback; **failure swallowed silently** (QA-12, low).
- New chat → greeting screen + 4 suggestion cards ✓ (see `../greeting/`).

## Issues
### QA-09 (High) — silent chat-persistence failure window
During 12:33–12:59Z, **nine UI chats produced zero DB rows** while the same server process later
persisted fine (API probe 13:05:48Z → rows; UI probe → rows; cache-busted reload restores from DB).
Facts established:
- Neon `messages` table was empty after the window (`count=0`); history search + export returned empty.
- The same save path (`onEnd → saveChat`) demonstrably works — direct Drizzle transaction probe inserted
  and read back rows; post-window UI/API chats persist and survive reloads.
- Root cause is **masked**: `void saveChat(updated).catch(() => {})` swallows every failure.
- Browser **bfcache** masked the loss during manual testing (sessions "restored" without any DB rows);
  cache-busted load showed `NO SESSIONS YET` (`screens/10-os-fresh-load-empty-db.png`).
- Only observable in-between event: creation of a new file under `tests/` + vitest run, plausibly
  invalidating Turbopack's module graph so the next request recompiled the route from current source
  (server had been running for ~26h with hot reloads).
**Impact:** users lose transcripts silently; the swallow makes diagnosis impossible.
**Recommendations:** (1) log saveChat failures (`console.error`); (2) surface a persistent "last save
failed" indicator; (3) add an in-repo regression test that saves via the route handler and asserts DB rows;
(4) investigate Turbopack stale-module behavior for long-lived dev servers; (5) consider a periodic
reconcile job that detects transcript/DB drift.

### QA-10 (Low-Med) — React duplicate keys in RECENT
Two sessions share the title "Make me a quiz about nestjs" → repeated console errors
`Encountered two children with the same key` (found in `.next/dev/logs/next-development.log`).
Recommend keying sidebar rows by session id, not title.

## Edge cases covered
Long input (15k) ✓ · empty-send disabled ✓ · XSS in adjacent surfaces safe (see `../data/`) ·
new-chat + undo both directions ✓ (`../new-chat/`).
