# Flow: API Security & Validation Sweep

**Prerequisites:** none (negative probes run without cookies); session cookie used for positive controls.
**Scope:** authentication on every route, header-auth paths, input validation, size limits.

## Unauthenticated sweep (no session cookie)
| Endpoint (GET unless noted) | Result |
|---|---|
| `/api/settings` | 401 ✓ |
| `/api/data/todos` · `notes` · `memories` · `events` · `reminders` · `automations` · `automations/runs` | 401 ✓ ×7 |
| `/api/documents` · `/api/documents/search` | 401 ✓ |
| `/api/tasks` (scheduled agents) | 401 ✓ |
| `/api/usage` · `/api/backup` | 401 ✓ |
| `/api/history/export` · `/api/history/search` | 401 ✓ |
| `/api/push` · `/api/hooks` | 401 ✓ |
| `/api/images` · `/api/videos` | 401 ✓ |
| `/api/telegram` | 405 (POST-only route) ✓ |
| POST `/api/settings` · `/api/data/todos` · `/api/documents` · `/api/tasks` | 401 ✓ ×4 |

**Result: 23/23 negative probes correctly rejected.**

## Header-auth paths
- **`/api/cron`**: no auth → 401; `x-jarvis-key: jarvis` → 200 `{ran, results, reminders, automations}`;
  `Authorization: Bearer $CRON_SECRET` supported in code (not set locally).
- **`/api/hooks/<source>`**: missing secret → 401; wrong secret → 401; valid secret → 200 `{"accepted":1}`
  and event recorded in `GET /api/hooks` (`events[]`, `processed:false` until a rule consumes it).

## Validation positives (authed)
- Scheduled task create → 201; invalid cron → 400; missing name → 400.
- Documents: text upload → 201 `{chunks:1}`; 420 KB text → 413; `.exe` → 400; search (POST) → scored results.
- Settings PUT: accepted fields persist (re-verified: `disabledSkills` round-trips; prior QA-1 regression suite green).
- Skills: GitHub install → 201; unknown repo → 502 `{error:"fetch failed: 404 …"}`.

## Issues
None. Auth posture is consistent across every route.

## Recommendations
- Consider a tiny integration test that asserts the 401 sweep so new routes can't ship unguarded
  (currently only `tests/api-auth.test.ts` covers a subset).
