# QA Evidence Package — JARVIS Assistant

**Audit date:** 2026-11-04 · **Branch:** `wip/feature-wave` (head `4bae1a3` + evidence commit)
**Environment:** localhost:3001 (Next 16 dev), provider `http://localhost:20128/v1` (model `openrouter/z-ai/glm-4.7-flash`, key `roxy`), local PGlite, mock RSS feeds live.
**Method:** agent-browser (CDP headless Chrome) + API-level probes; unit suite `npx vitest run` = 24 files / 122 tests green at audit time.

## Contents
- `report.md` — executive summary, issue register, coverage matrix
- `flows/` — cross-cutting journeys: `auth`, `navigation`, `responsive`, `accessibility`, `error-paths` (each with `flow.md` + `screens/`)
- `features/` — `chat`, `greeting`, `tools`, `memory`, `research-mode`, `code-execution`, `documents`, `scheduled-agents`, `push`, `skills`, `settings`, `data` (each with `feature.md` + `screens/` + `flows/`)
- `fixtures/stark-notes.md` — test document used for RAG upload

## Issue register (summary — full detail in `report.md`)
| ID | Sev | Area | Summary |
|----|-----|------|---------|
| QA-1 | **High** | Settings API | PUT allowlist drops `sttApiKey`, `location`, `embeddingsModel`, `vapid*`, `disabledSkills` → silently never persisted |
| QA-2 | **Major** | Documents UI | Upload fails silently: stuck "Indexing…", fetch never fires, unhandled rejection |
| QA-3 | Minor | Auth a11y | Login error not announced (`role="alert"` missing) |
| QA-4 | Minor | Auth UX | No logout control anywhere |
| QA-5 | Minor | Chat a11y | No `h1` on chat page; assistant markdown text absent from a11y tree |
| QA-6 | Minor | Responsive | ~~Error toast overlaps footer disclaimer at 390×844~~ **Closed 2026-11-30 — obsolete:** the elle-rebrand removed the footer disclaimer and errors now render inline in the transcript (no floating toast). Re-verified at 390×844 (`02-mobile-chat-rebrand.png`) |
| QA-7 | Minor | Chat UX | Tool invocations invisible (no tool-status chips) |

**Verdict:** all core flows function end-to-end with a real model. QA-1/QA-2 found 2026-11-04 and **fixed + re-verified the same day** (see report.md). No known ship blockers.
