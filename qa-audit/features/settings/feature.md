# Feature: Settings (both UIs)

**Prerequisites:** authenticated session.
**Surfaces:** `/os#/settings` (5 sections) and `/basic/settings` (11 topic badges).

## /os sections (screenshots `screens/01…06-os-settings-*.png`)
| Section | Contents verified |
|---|---|
| MODEL | Base URL, masked API key (`apiKeySet:true`, value not echoed), FETCH /MODELS, manual model ID, vision/tools/code-exec toggles, image mode radio (programmatic/model), video model, TTS voice, STT key, location, embeddings model |
| KNOWLEDGE | Upload documents, RSS feed URLs textarea + SAVE FEEDS, Skills list (3) with On toggles + Remove, install-by-repo |
| CHANNELS | Gmail card (env vars missing reported), Telegram bridge (STATUS from env), correct unconfigured states |
| AUTOMATION | Scheduled agents (name/kind/cron/instructions/CREATE), Notifications (ENABLE ON THIS DEVICE / SEND TEST), Webhooks (secret + events) |
| SYSTEM | Usage (57 calls / 616,297 tokens — matched `/api/usage` exactly), DOWNLOAD BACKUP (63.5 KB JSON ✓), RESTORE FROM FILE… |

## /basic topics (screenshots `screens/07…08-basic-settings-*.png`)
- 11 topic buttons with live status badges: AI provider (model name), Voice (Daniel), News feeds (4),
  Skills (3 installed), Documents (0 indexed), Gmail (env vars missing), Telegram (not configured),
  Scheduled agents (N agents — updated live during the audit), Notifications (server ready),
  Usage & backup (N calls / 30d), Webhooks (no secret yet → shows secret after generation).

## Persistence (regression area — prior QA-1)
- `disabledSkills` round-trip via `PUT /api/settings` verified live (`[] → ["brand-guidelines"] → []`).
- Regression suite `tests/api-settings.test.ts` green (full-field roundtrip).
- README says "all settings fields save automatically"; the **News feeds** group has an explicit SAVE FEEDS
  button — intentional grouping, but worth harmonizing the copy.

## Issues
- **QA-11 (low):** legacy `ttsVoice` value (`en-GB-RyanNeural`) never migrated; falls back to Daniel at
  synthesis; UI selection shows the fallback (not the stored dead value). See `../voice/`.
- Unlabeled file inputs (a11y) — see `../../flows/accessibility/`.

## Recommendations
- Show "(fallback)" next to the voice selector when the stored value is unknown.
