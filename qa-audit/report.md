# QA Report — JARVIS Assistant comprehensive audit

> **FIX PASS 2026-12-11 (post-audit):** QA-08 ✓ fixed (OS greeting + chips ported to `useOsChat`, gated
> on empty bootstrap, live-verified), QA-09 ✓ phase-1 mitigation (save failure now logged
> `console.error("[chat] transcript save failed:")`), QA-10 ✓ fixed (sidebar keys `id-index`),
> QA-11 ✓ fixed (legacy voice migrates to `bm_daniel` on first synthesis), QA-12 ✓ fixed (share shows
> Shared/Copied/failed note), QA-14 ✓ fixed (inactive views `visibility:hidden` + `aria-hidden` — only
> one exposed h1, live-verified; file inputs labeled), QA-15 ✓ fixed (synchronous `useSubmitGuard` in
> all 10 data add-forms, triple-click → 1 row, live-verified). `tsc` clean, `eslint --max-warnings=0`
> clean, 265/265 unit tests green. QA-09 remains "mitigated not diagnosed" — phase 2 should add a
> persistence e2e and a save-failure UI indicator.

**Date:** 2026-12-11 · **Branch:** working tree at audit time (post-wave, elle-rebrand OS UI)
**Env:** `next dev` :3000 (Turbopack, PID 28640), Neon Postgres, OpenRouter `nvidia/nemotron-3.5-lightning:free`
(vision+tools), programmatic image mode, 4 live RSS feeds, Kokoro TTS.
**Method:** agent-browser CDP (1440×900 + 390×844), curl API probes (positive/negative/auth sweep),
direct DB ground-truth probes, `vitest` regression run.
**Artifacts:** 90 screenshots + 2 ARIA dumps in this package (see README.md for the tree).

## Executive summary
The application is **functionally healthy end-to-end**: every core journey works against the live model —
auth, streaming chat, multi-turn context, the full agent tool loop (todos/weather/documents), programmatic
image generation, the interactive quiz (including wrong-answer + results states), deep research with
multi-hop search + citations + confidence, memory injection, scheduled agents (report + audio + clearsurviving
server rows), webhooks, documents RAG, skills lifecycle, usage, and backup. API auth posture is airtight
(23/23 unauthenticated probes → 401). The unit suite is green: **40 files / 265 tests**.

Two **high-severity** findings were logged this run; the remainder are moderate/low UX and a11y items.
Prior-audit fixes (QA-1 settings persistence, QA-2 upload surfacing, QA-3 alert role, QA-4 logout,
QA-7 tool chips) were all **re-verified as holding**.

## Coverage matrix
| Area | Happy | Negative | Boundary | State | Evidence |
|---|---|---|---|---|---|
| Auth | ✓ redirect+login+logout | ✓ wrong passphrase, 23×401 sweep | empty-submit gated | deep-link gating, cookie persistence | flows/auth, flows/api-security |
| Greeting | ✓ /basic + live headlines | — | — | OS gap (QA-08) | features/greeting |
| Chat | ✓ stream, multi-turn, actions, model picker | provider guards (code) | ✓ 15k chars | ✓ new-chat undo both ways | features/chat, features/new-chat |
| Persistence | ✓ post-window saves verified | ✓ QA-09 silent-loss window found | 50-msg limit (unit) | ✓ clears + epoch race guard | features/chat |
| Tools | ✓ todo add/list, weather, docs | weather w/o location works | — | tool chips, stop button | features/tools |
| Memory | ✓ remember (agent+user), forget | — | — | ✓ injected into digest | features/memory |
| Research | ✓ 4×SEARCH+6×READ, citations, confidence | — | 12-step cap | mode radio state | features/research-mode |
| Images | ✓ programmatic gen + gallery | 401 unauth | — | mode radio | features/images |
| Quiz | ✓ full loop + results | wrong-answer state ✓ | 3 questions | restored widget interactive | features/quiz |
| Voice | ✓ TTS 200, sound persisted | — | 1000-char TTS slice | ON/OFF across UIs | features/voice |
| Data UI | ✓ CRUD ×5 entities + history | 401s | datetime UTC conversion | undo windows | features/data |
| Documents | ✓ upload/search/RAG/delete | ✓ 413/400/401 | 400 KB cap | keyword fallback | features/documents |
| Settings | ✓ both UIs, values persist | ✓ | masked key | section state | features/settings |
| Skills | ✓ install/disable/delete | ✓ 502 bad repo | slug handling | disable persists | features/skills |
| Scheduled | ✓ create→run→report+audio | ✓ 400/401, window logic | 60s cap note | server rows survive clears | features/scheduled-agents |
| Webhooks | ✓ ingest + event log | ✓ 401×2 | 100 KB cap | lazy secret | features/webhooks |
| Push | ✓ test endpoint | — | — | dev-blocked subscribe (by design) | features/push |
| Usage | ✓ UI/API parity | 401 | 30-day window | — | features/usage |
| Backup | ✓ export 63.5 KB | 401 | — | secrets excluded | features/backup |
| Responsive | ✓ both UIs @390px | — | — | drawer/overlay | flows/responsive |
| Accessibility | ✓ focus rings, labels, alt, lang | ✓ QA-14 headings, unlabeled file inputs | — | — | flows/accessibility |
| Unit suite | ✓ 40 files / 265 tests green | — | — | — | vitest run 2026-12-11 |

## Issue register (this audit)
| ID | Sev | Area | Summary |
|----|-----|------|---------|
| QA-08 | **High** | Greeting / OS | OS UI (default surface) never calls `/api/greeting` and shows no suggestion chips: empty transcript renders as a dead screen; contradicts README/USER_GUIDE. Root cause: greeting wired only into `/basic` ChatView. Fix: port greeting+chips to OS empty state. Evidence: `features/greeting/` (3 screenshots + network log). |
| QA-09 | **High** | Chat persistence | A ~25-min window where 9 UI chats persisted **zero** rows (history search/export empty) on the same server that later persisted fine; cause masked by `saveChat(...).catch(() => {})`. Persistence verified working after (UI+API+cache-busted reload). Browser bfcache masked it during manual testing. Fix: log failures, surface a save-failed indicator, add route-level persistence test, investigate Turbopack stale modules on long-lived dev servers. Evidence: `features/chat/feature.md` (full evidence chain). |
| QA-10 | Low-Med | Chat UI | React duplicate-key errors in RECENT list when two sessions share a title (found in dev log, reproduced by list state). Key by session id. |
| QA-11 | Low | Voice | Legacy `ttsVoice` (`en-GB-RyanNeural`) never migrated; silently maps to `bm_daniel`. UI shows the fallback — harmless but stale. Migrate on read. |
| QA-12 | Low | Chat UX | "Share conversation": `navigator.share` rejection swallowed; clipboard fallback gives no feedback. Add a toast/copied indicator. |
| QA-13 | Info | Documents UI / tooling | CDP file-injection creates unreadable `File`s (`size:0`) → upload fetch fails **in the automation environment only**. In-page synthesized Files upload fine (201). Not an app bug; re-test UI uploads on a headed browser or fix tool config. Evidence chain in `features/documents/`. |
| QA-14 | Moderate | A11y / OS | All four views mounted; 4 `h1`s per page; inactive headings exposed via `opacity:0`; file inputs unlabeled in both settings UIs. Fix: render/`display:none` inactive views, single h1, label inputs. |
| QA-15 | Low | Data UI | Todo ADD lacks double-submit guard → duplicate rows. Debounce/disable while pending. |

**Prior-audit register status (2026-11-04):** QA-1 ✓ still fixed (roundtrip re-verified + unit suite),
QA-2 ✓ fix intact (error surfaces inline), QA-3 ✓ alert role present, QA-4 ✓ logout exists in both UIs,
QA-5 partial (sr-only h1 exists; multiple-h1 issue new as QA-14), QA-6 closed (obsolete), QA-7 ✓ tool
chips render.

## Regression risks
1. **Swallowed errors** (`saveChat`, hook rule runner, TTS fallback): silent failure modes hide real bugs
   from users and logs — the root enabler of QA-09.
2. **Long-lived dev server + Turbopack**: module state can go stale after heavy file churn; QA-09's window
   is consistent with a stale compiled route. Restart dev servers after pulling waves.
3. **bfcache** masks server-side data loss in manual testing — always cache-bust when verifying restore.
4. PGlite-under-vitest on this Windows box intermittently fails to init (one flake observed; suite green
   on re-run patterns from prior audits) — keep an eye on CI parity.

## Recommendations (priority order)
1. **QA-08 + QA-09**: port greeting/chips to OS; log + surface save failures; add a chat-persistence e2e
   (send via route handler → assert DB row → reload → assert restore).
2. **QA-14**: single-h1/view-gating in OS; label file inputs; manual SR pass on transcript + quiz.
3. **QA-10/12/15/11**: key sidebar by id; share feedback; submit guards; voice migration.
4. Add the 401-sweep as a permanent integration test so new routes can't ship unguarded.
5. Document the `?id=` query-param DELETE convention in the API docs (curl users will 400 otherwise).

## Test-data impact disclosure
Audit-created rows were all removed after testing (final state = as-found: todos `[12]`, empty
notes/memories/events/reminders, no tasks/documents/skills changes, sound ON, no hook secret).
The pre-existing chat sessions were permanently cleared via the (working, documented) New-chat flow during
auth testing — see README.md.
