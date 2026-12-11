# Feature: Code Execution (run_code)

**Prerequisites:** Settings → "Allow code execution" (was OFF as-found; left OFF).
**Coverage this run:**
- Toggle state verified OFF in Settings (both UIs) — opt-in gate respected.
- Route + timeout behavior unit-covered (`tests/` suite green: real Node subprocess, 10s timeout,
  child-error capture per prior audit evidence `../../qa-evidence/features/code-execution/`).
- No live run this session (opt-in left off to keep the as-found state; enabling spawns a subprocess which
  is outside the audit's safety envelope).

## Prior-audit evidence (still valid)
- `2^20 = 1,048,576` computed live; child errors captured as tool output; timeout enforced (unit).

## Issues
None.

## Recommendations
- When enabling run_code for a live pass, assert the transcript labels the code tool distinctly (users
  should see "RUN CODE" chips — chip system already exists for other tools).
