# Feature: Web Push notifications

**Screens:** `screens/`

## Covered behaviors
- **VAPID auto-generation:** first `GET /api/push` generated and persisted a 64-char public key (observed `BLvTXr9p_…`); second call reuses it (unit-tested idempotence).
- **Subscribe endpoint:** POST upsert by endpoint (session-auth, unit-level contract).
- **Send test:** `POST /api/push/test` → 200 `{sent:0}` with no subscriptions; dead (410/404) endpoints pruned (unit-tested `tests/push.test.ts`).
- **Task hook:** successful scheduled run calls `sendPushToAll("JARVIS: <name>", …)` fire-and-forget (unit-verified wiring).

## Headless limitations (documented, not bugs)
- `Enable on this device` requires `Notification.requestPermission()` + a service worker registration; dev server skips SW registration on localhost by design, so the button cannot complete in this headless audit. `01-enable-attempt.png`, `03-enable-result.png`, `04-push-message.png`
- Real verification requires a production build (or installed app) with a user gesture — user-gated.

## Recommendation
Surface the exact blocker in the button result message (currently generic) — e.g. distinguish "no service worker (dev)" vs "permission denied".
