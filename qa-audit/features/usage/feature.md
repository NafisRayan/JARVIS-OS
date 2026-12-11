# Feature: Usage

**Prerequisites:** some model traffic (generated during the audit: ~16 chat calls).
**Verified:**
1. `GET /api/usage` → 30-day aggregate `{totals:{requests,promptTokens,completionTokens}, byDay[], byRoute[]}`.
2. **UI parity:** SYSTEM section shows "57 model calls · 616,297 tokens" + per-route rows
   (`chat · 57 CALLS · 616,297 TOK · 11,952 MS`) — values matched the API exactly at capture time.
   `../settings/screens/06-os-settings-system.png` + `screens/01-os-usage-stats.png`.
3. /basic badge shows "Usage & backup N calls / 30d" and updated live during the audit (59 → 60 calls).
4. Unauthenticated → 401 ✓.

## Issues
None.

## Recommendations
- byDay is available in the API but not charted in either UI — a sparkline would fit the dense-but-calm design.
