# Phantom UI — parallel JARVIS front-end (design spec)

**Date:** 2026-11-30
**Status:** Draft — user was AFK; defaults chosen by agent, flagged ⚠️ for review below.
**Request (user, verbatim intent):** "I want all the features to be implemented in the UI of Phantom, but not to change the actual UI. Just our features -> Phantom UI." Both UIs live side by side; the current elle-rebrand UI stays untouched and default.

## 1. Goal

A second, fully featured JARVIS front-end at route **`/phantom`**, styled after the
Phantom Studios aesthetic (`phantom-clone/` reference build), talking to the exact same
APIs and data as the existing UI. Zero visual or behavioral change to the existing UI.

## 2. Chosen approach (and rejected alternatives)

- **A (CHOSEN) — parallel route + parallel component family:** `src/app/phantom/` route
  with its own layout and CSS scope; new client components under
  `src/components/phantom/`. Thin glue (session grouping, small helpers) is **duplicated**
  into the phantom module rather than extracted from `ChatClient.tsx` — guarantees the
  existing UI files are untouched (user's hard requirement) at the cost of some
  temporary duplication.
- B (rejected) — theme toggle inside `ChatClient`: would entangle two design systems in
  a 1450-line component and necessarily modifies the existing UI. Violates the constraint.
- C (rejected) — serve `phantom-clone/` static site in an iframe: it has no JARVIS features.

⚠️ **AFK default:** the existing UI gets **no link** to `/phantom` (purest reading of
"don't change the actual UI"). It is reached by URL/bookmark. If you want a visible
switch control on either side, say so — it is a 5-line addition.

## 3. Feature parity map

### Phase 1 (this implementation)
| Feature (existing UI) | Phantom UI implementation |
|---|---|
| Streaming chat w/ tool calling | Same `/api/chat` SSE; transcript in Phantom type system |
| Tool-status chips | Mono `[TOOL:LABEL]` chips, Phantom motion |
| Chat / Deep Research modes | Pill nav segment (clone's pill nav style) |
| Image attach + preview + remove + image-only send | Same endpoints; Phantom thumbnail treatment |
| Read aloud (Kokoro TTS) + mute | Sound toggle in top chrome (clone's `SOUND [ON/OFF]` idiom) |
| Mic STT (web Speech API / cloud STT) | Composer mic button, same hooks (`useSpeechInput`) |
| Suggested follow-ups | Mono link row under last reply |
| Conversation history + New chat | **Infinite draggable grid** (clone's signature): sessions as tiles; click loads conversation; "NEW" tile starts new chat |
| Copy / rate / regenerate actions | Icon row per message, hairline separators |
| Auth | Same session cookie — `src/proxy.ts` already gates every non-excluded path, `/phantom` inherits it with no code |
| Dead-storage guard | Same degrade-to-banner behavior |
| Model display | Mono readout in top chrome |

### Phase 2 (follow-up, not in this pass)
- Phantom-styled Settings and My data (meanwhile `/phantom` links to the existing `/settings` and `/data` pages — same features, existing styling).
- Voice conversation mode (full-screen voice session), camera capture, quiz player, share sheet.

## 4. Design system (from `phantom-clone/css/styles.css`)

- Colors: bg `#030303`, white `#fff`, grey `#6f6f6f`, grey-2 `#9a9a9a`,
  hairline `rgba(255,255,255,.14)`, pill bg `rgba(255,255,255,.16)`, tag bg `#242424`.
- Type: chrome/labels in `"IBM Plex Mono", monospace` (Google Fonts, loaded by phantom
  layout only); message content in the clone's sans stack
  (`-apple-system, "Helvetica Neue", Helvetica, Arial, "Segoe UI", sans-serif`).
- Motion: `cubic-bezier(.22,.9,.28,1)`.
- Layout: fixed top chrome (logo/wordmark, tagline, readouts, sound toggle, pill nav),
  hairline dividers, everything else black canvas.
- All phantom styles live in **`src/app/phantom/phantom.css`** with `ph-` prefixed
  classes — no global leakage into the existing UI (existing `globals.css` untouched).

## 5. Architecture

```
src/app/phantom/page.tsx        — server component; builds the same bootstrap the
                                  existing page.tsx builds (messages, model, flags);
                                  duplicated ~40 lines, does not import page.tsx
src/app/phantom/layout.tsx      — loads IBM Plex Mono + phantom.css
src/app/phantom/phantom.css     — all ph-* styles
src/components/phantom/
  PhantomApp.tsx                — client root: useChat wiring, view state
  Transcript.tsx                — message list, actions, tool chips, follow-ups
  Composer.tsx                  — textarea + attach + mic + send/stop + modes
  HistoryGrid.tsx               — infinite draggable tile grid of past sessions
  TopChrome.tsx                 — wordmark, model readout, sound toggle, pill nav
  phantomHelpers.ts             — groupSessions/firstText copies (phantom-local)
```

- Reused untouched: all `/api/*` routes, `useChat` (`@ai-sdk/react`),
  `useVoiceInput`/`useSpeechInput`, `VoiceOut` (speak/stop/mute), `/api/tts`,
  `chatStore` (server side).
- HistoryGrid drag/inertia: React port of the essential math from
  `phantom-clone/js/infinite-grid.js` (pointer drag + wrap-around rows); mobile
  (<768px) falls back to a simple snap-scroll row list.

## 6. Error handling

Same patterns as the existing UI: failed chat → inline error row; dead storage →
banner; TTS failure → speechSynthesis fallback (already inside `VoiceOut`).

## 7. Testing

- Unit: `phantomHelpers.groupSessions` (copied logic — lockstep test with the
  original's semantics).
- No unit tests for ph-* presentation components (repo convention; verified by browser E2E).
- E2E: dev server → login → `/phantom`: send message (mock provider), streamed reply,
  tool chip, read-aloud request 200, grid tile click loads conversation, new chat works.
- Gates: `tsc`, `vitest`, `build`, plus a screenshot of `/phantom`.

## 8. Self-review notes

- No TBDs. Scope: Phase 1 only is a single-plan-sized chunk; Phase 2 gets its own spec later.
- Ambiguity resolved: "all features" = parity target; Phase 1 covers the chat surface,
  which is where 90% of interaction lives. Settings/Data reuse existing pages until Phase 2.
