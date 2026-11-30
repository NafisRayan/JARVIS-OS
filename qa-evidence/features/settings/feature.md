# Feature: Settings

**Screens:** `screens/`

## Covered behaviors
- **Fetch /models:** happy path returns live model list (`openrouter/z-ai/…`, `auto/best-*`); wrong key → provider 401 message surfaced; unreachable host → "fetch failed". API evidence + `01-fetch-models-unreachable.png`.
- **Save:** persisted fields round-trip (verified via GET after PUT: baseUrl/model/toolCapable/codeExecution…).
- **Load state:** all sections render from persisted settings on reload; API key masked (`••••`).
- **Gmail:** unconfigured state renders explanation + Connect button (`/api/gmail/auth` 400 "not configured" path observed in dev log).

## Broken behavior (QA-1, High)
- PUT allowlist drops `sttApiKey`, `location`, `embeddingsModel`, `vapidPublicKey`, `vapidPrivateKey`, `disabledSkills`. Visible proof: Location field shows **placeholder** "Dhaka" (not value) after having been saved earlier; embeddings model likewise; skill-disable toggles revert on reload. `01-fetch-models-unreachable.png` (Location placeholder visible).

## Edge cases
- Trailing-slash base URL stripped on save (unit-tested).
- Corrupt `rssFeeds` JSON falls back to defaults (unit-tested).
- Partial patch leaves other fields intact (unit-tested).

## Recommendation
**Fix QA-1** (route allowlist) — one-line-per-field change; then add a settings PUT roundtrip regression test covering every field.
