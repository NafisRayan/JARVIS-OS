# Feature: Push Notifications

**Prerequisites:** VAPID keys (present in settings); HTTPS for real subscriptions.
**Verified this run:**
1. VAPID public key exists in settings (`vapidPublicKey` present via `/api/settings`) — "server ready"
   badge in /basic notifications topic.
2. `POST /api/push/test` (authed) → **200 `{"sent":0}`** — no subscriptions registered, clean no-op, no crash.
3. Browser subscribe not possible on localhost (Notification permission gated to secure contexts; dev
   HTTP + headless) — matches README: "requires HTTPS". Endpoint + VAPID generation unit-covered
   (`tests/push.test.ts` green, including dead-subscription pruning).

## Issues
None.

## Recommendations
- The UI could hint "subscription requires HTTPS deployment" next to the enable button on localhost.
