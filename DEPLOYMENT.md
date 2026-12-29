# Deployment checklist — OGAM parity release (branch `feat/ogam-parity`)

Do these in order. Steps 1–3 must happen **before** the new code serves traffic.

## 1. Database schema (required)

The release adds columns to existing tables (`settings`, `messages`, `memories`, `documents`, `push_subscriptions`) and new tables (`providers`, `projects`, `conversations`, `personas`, `mcp_servers`, `films`, `devices`, `pair_codes`, `inbox_items`, `auth_state`, `webauthn_credentials`, `auth_challenges`).

Drizzle selects every column, so an un-pushed database breaks `getSettings()` and chat.

```bash
DATABASE_URL=<neon pooled url> npx drizzle-kit push
```

> ⚠️ During development, `drizzle-kit push --force` was run with this repo's `.env.local`. That file points at the Neon database, so **the schema may already be applied there**. All parity changes are additive. Still, `--force` auto-approves dropping anything in the database that `src/db/schema.ts` does not define. Check that Neon still has every table and column you expect.
> `drizzle.config.ts` loads `.env.local`. To push against local PGlite, run `DATABASE_URL= npx drizzle-kit push`.

### Agent Browser update: `browser_sessions.screenshot_page_id`

This update adds one nullable column, `screenshot_page_id`, to `browser_sessions`. Without it, every Agent Browser request fails. Code from before the update keeps working once the column exists, so push the schema **before** the new code serves traffic. Do this for every database the app uses, including the one behind preview deployments.

Check whether the column is already there:

```sql
select 1 from information_schema.columns
where table_name = 'browser_sessions' and column_name = 'screenshot_page_id';
```

If this returns no row, push the schema with the command above. Do not use `--force`, and read the planned changes before you accept them: the only change expected from this update is the new column.

## 2. Environment variables

| Variable | Required | Why |
|---|---|---|
| `JARVIS_PASSPHRASE` | yes (existing) | login |
| `CRON_SECRET` | **yes for cron** | Auth for `/api/cron` (Vercel Cron sends it as `Authorization: Bearer`; GitHub cron sends it as `x-jarvis-key` from the `JARVIS_CRON_KEY` secret). The login passphrase is no longer accepted there; without this, cron returns 401. |
| `JARVIS_SECRET_KEY` | **strongly recommended** | AES-256-GCM key for API keys stored at rest (provider keys, search key, STT key, MCP headers/OAuth tokens). Without it, encryption falls back to a key derived from the passphrase, so **changing the passphrase makes stored keys unreadable**. Pick a long random string and never change it. |
| `TOOL_APPROVAL_SECRET` | recommended | HMAC secret binding chat approvals (send email, calendar, tasks, films, MCP write tools) to this server. Falls back to a value derived from the passphrase. |
| `APP_URL` | yes for pairing/passkeys/MCP OAuth | Public origin, no trailing slash. Used for the QR pairing link, the WebAuthn RP ID/origin and the MCP OAuth redirect (`/api/mcp/oauth/callback`). |
| `DATABASE_URL` | yes on Vercel (existing) | Neon pooled URL |

Existing secrets (Google, Telegram, VAPID) are unchanged.

## 3. Google re-consent (only if you want `send_email`)

The OAuth request now includes `gmail.send`. Accounts connected before this release keep working for read, drafts and calendar. To let JARVIS **send** email (always behind your in-chat approval), go to **Settings → Gmail** and reconnect once. Also add the `gmail.send` scope to the OAuth consent screen in Google Cloud.

## 4. Deploy

```bash
npm run check      # typegen + tsc + eslint + vitest (47 files / 344 tests at release)
npm run build
```

Push the branch and deploy as usual (Vercel or self-hosted). New dependencies: `@ai-sdk/mcp`, `qrcode`, `@simplewebauthn/server`, `@simplewebauthn/browser`.

## 5. After deploy

- Sign in. With no provider profile, the first-run wizard opens. Add a profile or skip it.
- **Settings → System → Security**: add a passkey (fingerprint / Windows Hello). Optionally set an idle lock.
- **Settings → Channels → Devices**: pair your phone from the QR code.
- On Android, install the PWA so JARVIS appears in the system **Share** sheet (Web Share Target).
- Existing provider keys stay plaintext until they are next saved. Re-save each profile once to encrypt it.

## Security behaviour to know

- **Login lockout:** after 5 wrong passphrases, sign-in locks for 60 s, doubling each time up to 1 h. The lock is global, so someone guessing could keep the passphrase login locked. **Passkey sign-in is exempt**, so register a passkey to always have a way in.
- **Idle lock** signs the session out (cookie dropped); it is not just a screen cover.
- **Paired devices** can chat and use the inbox. Only the main (passphrase/passkey) session can pair new devices, revoke or rename devices, or register passkeys. Revoking a device also deletes its push subscriptions.
- **Pairing codes:** one wrong guess invalidates every live code. If pairing fails, mint a new code.
- **MCP servers:** every tool needs approval by default (`*`). List specific tool names to let read-only tools run without asking.
- **Automations and Telegram** never get approval-gated tools (send email, calendar/task create, films, video, `run_code`) or MCP tools.
- **Share target** is POST-only (the OS share sheet). There is no GET/bookmarklet entry, because a GET entry would allow cross-site injection.

## Known limits

- Local/on-device models are deferred: see `docs/superpowers/future/local-models.md`.
- The Android native text-selection ("Improve") entry needs the Android SDK. The PWA share target covers sharing text into JARVIS until then.
- `make_film` renders clips in the background with Next `after()`. On Vercel Hobby (60 s) long clips get parked, and `check_video` or reopening the film links them later.
