# Flow: Authentication

**ID:** flows/auth · **Type:** cross-cutting · **Date:** 2026-11-03
**Prerequisites:** Fresh browser session, no session cookie. App running at localhost:3001. Passphrase `jarvis` (`.env.local`).

## Cases & Results

| # | Case | Steps | Expected | Actual | Evidence |
|---|------|-------|----------|--------|----------|
| A1 | Logged-out redirect | Open `/` unauthenticated | Redirect to `/login` | ✅ Redirected (307 via `src/proxy.ts`) | `01-logged-out-redirect.png` |
| A2 | Empty submit blocked | Open `/login`, observe button | `Enter` disabled until input non-empty | ✅ Disabled | `02-login-empty-enter-disabled.png` |
| A3 | Wrong passphrase | Fill `wrong-pass-123`, submit | Visible error, stay on login | ✅ "✕ Wrong passphrase, sir." rendered; 401 from `/api/auth` | `04-login-wrong-error.png` |
| A4 | Correct passphrase | Fill `jarvis`, submit | Redirect `/`, session cookie set | ✅ Landed on chat | `05-login-success-chat.png` |
| A5 | Authenticated deep-link | Open `/settings` with session | Page renders (no redirect) | ✅ Renders | `06-settings-authenticated-ok.png` |

## Details
- Cookie: `jarvis_session` (HttpOnly, SameSite=Lax, Max-Age 30d, Path=/) — verified via API tests (`tests/api-auth.test.ts`).
- Proxy matcher (`src/proxy.ts`) skips `/login`, `/api/auth`, static; all other pages gate.

## Issues found
1. **Minor (a11y/UX):** the wrong-passphrase error `<p>` ("✕ Wrong passphrase, sir.") is not exposed in the accessibility snapshot tree — visually present (see `04-login-wrong-error.png`) but likely missing an `aria-live`/`role="alert"`, so screen readers may not announce it. **Recommendation:** add `role="alert"` to the error paragraph.
2. **Minor (UX):** no "logout" control anywhere in the UI. Sessions only expire via cookie Max-Age. **Recommendation:** add a logout action in the sidebar/avatar menu.

## Edge cases covered
Empty input (disabled submit), wrong secret, correct secret, deep-link with/without session.

## Test data
Passphrases: `wrong-pass-123`, `jarvis`, `test-pass` (API-level in unit tests).

## Regression risk
Low. Auth is proxied centrally; unit tests (`tests/api-auth.test.ts`, `tests/auth.test.ts`) lock the token derivation and route behavior.
