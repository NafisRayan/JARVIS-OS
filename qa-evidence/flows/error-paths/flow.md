# Flow: Error paths

**Screens:** `screens/` (chat provider error lives in features/settings/screens)

| # | Case | Steps | Expected | Actual | Evidence |
|---|------|-------|----------|--------|----------|
| E1 | Unreachable provider | Set base URL to `http://localhost:9/v1`, chat "hello" | Friendly error in transcript | ✅ "Failed after 3 attempts. Last error: AI_APICallError: Cannot connect to API: bad port" | features/settings/screens/02-chat-provider-error.png |
| E2 | Bad API key on /models | `apiKey=WRONG_KEY` | Provider error surfaced | ✅ 401 invalid_api_key message | (API probe) |
| E3 | Unreachable /models | port 9 | Error surfaced | ✅ `{"error":"fetch failed"}` | (API probe) |
| E4 | Invalid cron | POST task `bad-cron` | 400 with reason | ✅ `invalid cron expression: bad-cron` | features/scheduled-agents |
| E5 | Skills repo without SKILL.md | `open-jarvis/OpenJarvis` root | Clear 502 + URL | ✅ | features/skills/screens/03 |
| E6 | Oversized document | >200k chars | 413 | ✅ (route + unit test) | — |
| E7 | Wrong auth passphrase | login | Visible error | ✅ (QA-3 a11y caveat) | flows/auth/screens/04 |
| E8 | Dead storage (PGlite corruption) | torn WAL | — | ❌ **whole page 500s** — known ops issue, reset recipe documented; recommend graceful "storage offline" UI | handover 2026-11-03 |

E1's error message is developer-facing (leaks internal error class names) — acceptable for single-user; consider softening if UI is shared.
