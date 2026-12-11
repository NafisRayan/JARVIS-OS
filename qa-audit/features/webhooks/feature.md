# Feature: Webhooks

**Prerequisites:** hook secret (generated lazily); optional automation rules.
**Route:** `POST /api/hooks/<source>` with `x-hook-secret` header.

## Verified behaviors
1. **Secret lifecycle:** `GET /api/hooks` exposes `{secret, events[]}` (UI badge flips "no secret yet" →
   secret once generated). Secret generation is lazy on first ensure — works.
2. **Auth:** no header → 401; wrong header → 401 (constant-time compare via `safeEqual`).
3. **Valid ingest:** `POST /api/hooks/github` with correct secret + JSON → 200 `{"accepted":1}`;
   event recorded with source, payload, `processed:false`, timestamp (verified in listing).
4. **Limits present in code:** >100 KB → 413 (header + body checks); invalid JSON → 400 (after auth).
5. **Rule execution:** triggered rules run post-response via `after()` (failures swallowed by design —
   noted as a QA-09-class observability gap for future rules debugging).
6. No webhook-triggered rules configured → event stays `processed:false` (correct).
7. Secret cleared after testing (settings PUT `""`) to restore as-found state.

## Issues
None.

## Recommendations
- Include a "copy secret" button and a curl example in the UI (developers will otherwise read the source).
