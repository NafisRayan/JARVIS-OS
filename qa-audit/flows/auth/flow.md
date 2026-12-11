# Flow: Authentication & Session

**Prerequisites:** logged-out browser session (fresh agent-browser session, no cookies). Passphrase `jarvis`.
**Scope:** redirect gating, login form states, wrong/correct passphrase, logout, deep-link gating, API session enforcement.

## Steps & results
1. `GET /` while logged out → **307 redirect to `/login`**. Expected ✓. Evidence: `screens/01-logged-out-redirect.png`.
2. Login form renders (h1 JARVIS, PASSPHRASE field, Enter). **Submit button is disabled while the field is empty** ✓ — `screens/02-login-typed-enabled.png` shows enabled state after typing.
3. Wrong passphrase `wrongpass` + Enter → inline error **"✕ WRONG PASSPHRASE, SIR."** rendered in red; page stays on `/login`. Expected ✓ — `screens/03-login-wrong-error.png`.
4. Correct passphrase → lands on `/os` tools grid. Expected ✓ — `screens/04-login-success-os-tools.png`.
5. Deep links while logged out: `/os#/settings` and `/basic/*` all redirect to `/login` ✓.
6. Logout controls exist in both UIs: OS sidebar **LOG OUT** + Settings header; `/basic` sidebar **Logout** ✓ (closes prior-audit gap QA-4).
7. API enforcement: every `/api/*` endpoint returns **401** without a session (19/19 GETs + mutations swept — see `../api-security/flow.md`).

## Accessibility notes
- The wrong-passphrase error is wrapped in **`role="alert"`** — present in the ARIA tree (prior-audit QA-3 confirmed **fixed**).
- Field is a proper `textbox "PASSPHRASE"` (label associated).

## Edge cases covered
- Empty submit (button-gated, not just server-validated).
- Wrong passphrase shows persistent inline error (no redirect, no lockout — single-user app, acceptable).
- Session survives full page reloads and new tabs (cookie-based, as designed).

## Issues
None new. Prior QA-3/QA-4 verified fixed.

## Recommendations
- Consider rate-limiting/passphrase-attempt backoff for the public deployment case (low risk for a single-user tool, but trivial to add).
