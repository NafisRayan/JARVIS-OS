# QA Report — JARVIS Assistant comprehensive audit

**Scope:** all user flows, features, screens, states, edge cases, permission levels, error paths and interaction combinations reachable in the web UI + API, on branch `wip/feature-wave`.
**Env:** dev server :3001, real LLM provider (glm-4.7-flash via local OpenAI-compatible gateway), PGlite storage, live RSS, edge-tts, DuckDuckGo/Open-Meteo/GitHub integrations.
**Artifacts:** 49 screenshots + flow/feature docs + fixtures under this directory; unit suite 24 files / 122 tests green.

## Coverage matrix
| Area | Happy | Negative | Boundary | State | Evidence |
|---|---|---|---|---|---|
| Auth | ✅ A4 | ✅ A3 wrong pass, A2 empty | cookie shape | logged-out redirect A1, deep-link A5 | flows/auth |
| Greeting | ✅ live headlines | — | — | only when history empty | features/greeting |
| Chat | ✅ stream, multi-turn, actions | ✅ unreachable provider | ✅ 15k-char input, empty-send disabled | ✅ new-chat reset, empty-state chips | features/chat |
| Tools | ✅ add/list todos, weather, news | ✅ weather no-location | — | tool loop ≤6 steps | features/tools |
| Memory | ✅ remember + cross-session recall | — | — | injected into system prompt | features/memory |
| Research | ✅ citations + confidence | — | — | mode picker state | features/research-mode |
| Code exec | ✅ 2^20 = 1,048,576 | ✅ child errors captured | 10s timeout (unit-tested) | opt-in toggle | features/code-execution |
| Documents | ✅ API upload + search | ✅~~UI upload broken (QA-2)~~ fixed+verified | 200k cap (413), 400KB client | list/delete | features/documents |
| Scheduled agents | ✅ create/run/report/audio | ✅ invalid cron 400 | cron window logic | ✅ disable persists | features/scheduled-agents |
| Skills | ✅ install/list/reinstall | ✅ 404 repo → 502 msg | slug sanitization | ~~disable not persisted~~ fixed+verified (QA-1) | features/skills |
| Push | ✅ VAPID gen, test endpoint | — | dead-sub pruning (unit) | dev cannot subscribe (by design) | features/push |
| Settings | ✅ fetch models, save | ✅ bad key 401, unreachable | ✅ masked API key | ~~persistence broken~~ fixed+verified (QA-1) | features/settings |
| Responsive | ✅ 390×844 chat | — | — | sidebar → hamburger | flows/responsive |
| Accessibility | ✅ labels/alt/lang/focus | QA-3, QA-5 | — | — | flows/accessibility |
| Navigation | ✅ sidebar, recent, model picker, new chat | — | — | — | flows/navigation |
| My data UI | ✅ CRUD todos/notes/memories | ✅ 401 unauthenticated | ✅ empty states | ✅ forget affects recall | features/data |
| Unit suite | 130 tests green (added data-lib + settings-route suites) | — | — | — | `npx vitest run` |

## Issue register
- **QA-1 (High) — Settings PUT allowlist drops 6 fields. — FIXED 2026-11-04:** route forwards all typed fields; regression test `tests/api-settings.test.ts` (full-field roundtrip); live re-verified (location value renders after reload — `features/settings/screens/03-location-persists-fixed.png`; skill-disable persists — `features/skills/screens/06-disable-persists-fixed.png`). Original finding: `src/app/api/settings/route.ts` forwards only baseUrl/apiKey/model/vision/tool/tts/codeExecution/rssFeeds. `location`, `embeddingsModel`, `sttApiKey`, `vapidPublicKey/PrivateKey`, `disabledSkills` silently never persist; UI shows success. Proof: Location field shows placeholder "Dhaka" after save (features/settings/screens/01…png); skill-disable toggle reverts (features/skills/screens/04-skill-disabled.png + `GET /api/settings` → `"disabledSkills":"[]"`). **Fix:** forward the missing typed fields (updateSettings already supports them; unit tests cover the store side).
- **QA-2 (Major) — Documents UI upload silently fails. — FIXED 2026-11-04:** `uploadDoc` wrapped in try/catch, error surfaced in UI (`Could not read or upload …`), input reset deferred. Live re-verified: UI upload indexes stark-notes.md (1 chunk) and lists it (`features/documents/screens/06-upload-fixed.png`, `07-upload-fixed-absolute-path.png`). Original finding: `uploadDoc` in settings page: message sticks at "Indexing stark-notes.md…", no `POST /api/documents` ever fires (network log), unhandled rejection recorded by dev overlay. API path works (201 + chunks). **Fix:** try/catch around `file.text()`+fetch with error state; defer `e.target.value=""` until after the async loop; investigate File-handle invalidation after input reset in Chromium.
- **QA-3 (Minor)** login error lacks `role="alert"` (visible in screenshots, absent from a11y snapshot).
- **QA-4 (Minor)** no logout control; session persists 30 days by cookie.
- **QA-5 (Minor)** chat page lacks `h1`; assistant markdown paragraphs sometimes missing from the a11y tree (verify with a real screen reader).
- **QA-6 (Minor)** mobile 390px: chat error toast overlaps the footer disclaimer (responsive/screens/01-mobile-chat.png).
- **QA-7 (Minor)** tool invocations invisible in transcript — no tool-status chips; add streamed tool-status UI (AI SDK v7 supports tool parts).

## Regression risks
1. PGlite data dir fragility (hard-killed dev tears WAL) — full page 500s; recipe documented in handover. Consider a resilience guard on `loadChat` (QA recommendation, not yet implemented).
2. `git add -A` swept a half-written vitest config into a commit during the wave — config now repaired; never replace it (kills `@/` resolution).
3. Provider swap to a model without tool support flips the whole tool layer off via one toggle — intended, but easy to misdiagnose as "tools broken".

## Recommendations (priority order)
1. ~~Fix QA-1 + QA-2 (ship blockers)~~ DONE — fixes + `tests/api-settings.test.ts` regression suite landed; add a UI-level upload test eventually.
2. Add `role="alert"`, logout, `h1`, tool-status chips (QA-3/4/5/7).
3. Cross-session memory: verified working; add a memory management screen (view/forget) before trusting it with users.
4. Persist `location` fix unlocks weather-by-default for briefings.
