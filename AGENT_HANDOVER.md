# AGENT HANDOVER — JARVIS Assistant

**Update 2026-12-15 — OGAM parity release (branch `feat/ogam-parity`, NOT pushed).**
- Plan: `docs/superpowers/plans/2026-12-14-ogam-parity.md` (33 tasks, 9 phases); local models deferred to `docs/superpowers/future/local-models.md`.
- New libs: providers (profiles, genParams), crypto (AES-GCM secrets), auth-guard (lockout), devices (QR pairing tokens `d1.<id>.<secret>`, accepted by `isValidSession`), inbox, film, mcp (+OAuth), projects (projects/personas/context), webauthn, storage-stats, setup, compaction, gen-meta, tool-router, advice, writing, attachments, i18n.
- UI layout: `src/components/shell` (app frame, nav, views), `tools`, `chat`, `code`, `browser`, `data`, `settings`; shared compositions in `shared`, shadcn primitives in `ui`. There is one UI, served at `/`.
- Chat: `parityChatOptions()` (transport body = project/persona/clientDevice + auto-resend after approvals). Server: `createJarvisAgent(..., { extraInstructions, toolContext })`, `toolApproval` for `APPROVAL_TOOLS` + MCP write tools.
- Tests: `tests/helpers/ddl.ts` builds CREATE TABLEs from the Drizzle schema. New tests should use `createTables(db)` instead of hand-written DDL.
- **Gotcha:** `drizzle.config.ts` loads `.env.local`. On this machine that is Neon, so `drizzle-kit push` hits production. Use `DATABASE_URL= npx drizzle-kit push` for local PGlite.
- Suite: 47 files / 344 tests; `npm run build` green. Deploy steps: `DEPLOYMENT.md`.

**Update 2026-12-02b — SSRF hardening round 2: C1 mapped-IPv6 bypass closed + W-fixes (post-review).**
- **C1 (critical, live-proven bypass):** WHATWG canonicalizes `[::ffff:169.254.169.254]` to hex `[::ffff:a9fe:a9fe]` — the old dotted-string strip was dead code and mapped forms DIALED the embedded IPv4. `isPrivateAddress` now parses IPv6 numerically (8×16-bit groups, dotted-quad tail included): mapped + deprecated `::/96`, `::`, `::1`, ULA `fc00::/7`, full `fe80::/10` (old check missed `fe90::`–`febf::`), NAT64 `64:ff9b::/96`, 6to4 `2002::/16`, Teredo `2001:0::/32`, multicast `ff00::/8`; unparseable addresses fail closed.
- **Redirect hygiene (W5):** `safeFetch` strips `Authorization`/`Cookie` when a hop crosses origins and downgrades 301/302/303 POST→GET.
- **`readBodyBytes` (W3) now THROWS** on over-cap or empty body — truncated/empty media can no longer be persisted as a successful generation (the old truncation silently stored 0-byte images).
- **Real media timeouts (W4):** image download 120s, video clip 300s (the 15s default aborted mid-download of large paid-for clips).
- **Scope widened (W2):** `embeddings.ts` (user `baseUrl`) and `tools/news.ts` `fetchFeeds` (user-configured RSS URLs) now go through the guard. STILL unguarded, deliberately: the AI-SDK chat/personal provider fetches (`createOpenAICompatible`) and whisper STT — same user-`baseUrl` class, excluded so self-hosted localhost providers keep working; strictness for those deployments is the `JARVIS_ALLOW_PRIVATE_URLS=1` escape hatch. Known limitation documented in `safe-fetch.ts`: the DNS-rebinding TOCTOU window is NOT closed (needs an undici dispatcher; dependency deliberately not added for this single-user app).
- **Minor:** `/api/models` surfaces "blocked internal host: …" and "returned invalid JSON" distinctly instead of one generic 502.
- **New tests:** mapped-IPv6 + tunnel-range blocks, per-hop redirect re-validation + auth-strip + 303 downgrade, `readBodyBytes` cap/empty throws, videogen internal-baseUrl pre-fetch block. Suite: tsc clean; 34 files / 200 tests green.
- **Branch state:** `refactor/legacy-to-react-phantom-ui-responsive`, clean, 2 local commits ahead of origin (SSRF round 1 + round 2) — push/PR user-gated.

**Update 2026-12-02 — last SQA blocker closed: SSRF guard wired everywhere (branch merge-ready).**
- **SQA findings status (from the 12-01 merge-readiness review):** (2) root `/` was already fixed via `next.config.ts` redirects (`/` → `/os`); (1) SSRF wiring is now done — `safeFetch`/`safeFetchText`/`readBodyBytes` guard ALL flagged call sites: `/api/models` (`baseUrl`), `imagegen.ts` (`baseUrl` POST + the provider-response-controlled `first.url` download, 25MB cap), `videogen.ts` (create/poll/download, 100MB clip cap). Redirects re-validated per hop.
- **safe-fetch design notes:** internal hosts are blocked in production; `next dev` may target loopback providers (mock-provider, local Ollama) and self-hosted prod can opt in with `JARVIS_ALLOW_PRIVATE_URLS=1`. Unresolvable hostnames fail OPEN (fetch errors naturally) — failing closed would turn a provider DNS blip into a bogus "blocked" error, and the fake `prov.example` provider in tests relies on it. `openai.ts` chat streaming deliberately NOT guarded (same class of user-configured baseUrl; excluding it keeps self-hosted localhost providers working — reviewer scoped the finding to models/imagegen/videogen).
- **Regression tests:** `tests/api-models.test.ts` (public baseUrl lists through the guard; internal baseUrl in settings or POST body → 502 with zero fetches) + imagegen model-mode test (provider returns a cloud-metadata URL → download blocked pre-fetch, exactly one fetch observed). Suite: tsc clean, **34 files / 191 tests green**.
- **Branch state:** `refactor/legacy-to-react-phantom-ui-responsive`, clean, pushed, 71+ commits ahead of origin/master — ready for a PR.

**Update 2026-11-30 — branch merged to master; Kokoro TTS + attachments + video gen verified live (agent session).**
- **Branch cutover:** GitHub PR #1 merged the old `wip/feature-wave` into origin/master. The `wip/Switch-TTS-engine-from-Microsoft-Edge-to-Kokoro` line (which already contained feature-wave history) was fast-forwarded into local `master` and merged with origin/master — local master now `2d2d7db` + merge, **35 ahead of origin/master, NOT PUSHED (standing gate).**
- **E2E verified live (real provider, gemma-4-26b-a4b-it via OpenRouter):** login → chat streaming; **Kokoro TTS** (`POST /api/tts` 200, 321KB WAV 24kHz mono, worker path, ~1.3s warm / 41s cold model load); attachment preview (thumbnail + Remove image) **plus a fix:** image-only sends were impossible (`canSend`/`send()` required non-empty text) — fixed in `2d2d7db`, verified end-to-end (`POST /api/chat` 200 with image, no text). Video-gen Settings surface verified; **live video generation untested (no video model configured; spends provider credits — user-gated).**
- **Env bug found+fixed on this machine:** `kokoro-js` was in package.json/lockfile but missing from `node_modules` (stale install) → `/api/tts` returned 502 "Cannot find package"; `npm install` resolved. If TTS 502s on a machine, run `npm install` first.
- **Next.js 16.4.3 shows a known security-vulnerability advisory on `next dev`** (https://registry.npmjs.org/-/npm/v1/security/advisories/bulk) — upgrade is user-gated.
- **Suite at merge point:** tsc clean; 29 files / 149 tests green (pre-merge measurement, same tree content).

---
**Update 2026-11-04b — Wave 3: reminders, schedules-by-chat, image gen, Telegram, hooks, history search/export, backup, automations, My data, QA polish (branch `wip/feature-wave`, ~30 commits, NOT PUSHED).**
- **Reminders:** `reminders` table; `set_reminder` tool (chat natural language works — verified live); `/api/data/reminders` + Reminders panel in My data; `/api/cron` fires due reminders (push + chat-history row). Precision needs a per-minute scheduler locally — Vercel free cron is daily (documented).
- **Agent-created schedules:** `create_schedule` tool + `createScheduledTask()` helper in scheduler.ts (cron-validated). Model can now create its own recurring agents from chat.
- **Image generation — two modes (user-selectable in Settings):** `programmatic` = deterministic seeded procedural SVG (free, no model — `generateProgrammaticSvg`); `model` = provider `/images/generations` endpoint with `settings.imageModel`. `generate_image` tool stores to `generated_images`, serves via `/api/images/[id]` (session-auth; SVG raw, raster base64). Chat renders via markdown.
- **Telegram bridge:** `/api/telegram` webhook (self-auth via `x-telegram-bot-api-secret-token`; MUST stay in proxy matcher exclusion list); stateless per-message agent replies; `TELEGRAM_ALLOWED_CHAT_ID` allow-list; setup script `scripts/telegram-set-webhook.mjs`. User-gated: BotFather token + env vars + webhook registration.
- **Incoming hooks:** `/api/hooks/<source>` (self-auth `x-hook-secret`, stored `hook_events`, proxy-excluded) so external systems can push context; visible via `/api/hooks` GET; referenced by automation rules.
- **Chat history:** `search_history` tool + `/api/history/search`; export `.md`/`.json` via `/api/history/export`; UI in My data → Chat history.
- **Backup/restore:** `/api/backup` GET (JSON download, secrets excluded) / POST (restore); Settings section. Restore never touches API keys.
- **Automations:** `automation_rules` (WHEN/THEN natural language); agent-with-tools evaluates on cron ticks (rate-limited hourly per rule; Run now forces); UI in My data → Automations. Verified live: real model checked todos via tools and reported.
- **QA polish:** tool-status labels now cover ALL tools; Logout button + `/api/auth/logout`; login error has `role="alert"`; chat has sr-only `h1`; dead-storage guard renders a banner instead of 500ing the chat page.
- **New bug found+fixed during verify:** Telegram agent had used `export const dynamic = "force-dynamic"` — forbidden under cacheComponents (build error); removed + proxy exclusion added.
- **Suite:** 28 files / 146 tests green; build green; live E2E (real glm-4.7-flash): reminder via chat + cron firing, image gen end-to-end (SVG served), automation rule evaluated with tools, backup roundtrip, settings persistence.
- **User-gated:** Telegram bot token/env/webhook registration; an image-capable provider model for `model` mode; per-minute scheduler host for precise reminders.

**Update 2026-11-04b — "My data" UI (`/data`).** User-facing management for todos, notes and JARVIS's memories:
- New page `src/app/data/page.tsx` (design-system consistent): To-dos (add / complete / delete), Notes (add / delete), Memory (list with source + timestamp / add / Forget). Sidebar link "My data" (Database icon) + back-links on the page.
- Clean typed data layer `src/lib/data.ts` (the model-facing tools return JSON strings; UI needed structured rows).
- Session-authed routes: `/api/data/todos` (GET/POST/PATCH/DELETE), `/api/data/notes` (GET/POST/DELETE), `/api/data/memories` (GET/POST/DELETE). GETs use `await connection()` (cacheComponents) — so they are NOT unit-testable outside Next runtime; logic lives in `src/lib/data.ts`, covered by `tests/data.test.ts`.
- Verified live: chat-added todo appears and completes; note add via API + UI listing; memory Forget removes it and the model immediately stops recalling; re-add via UI input → model recalls again (screenshots in `qa-evidence/features/data/`).
- Suite: 26 files / 130 tests green; tsc clean. Branch `wip/feature-wave`, commits local, **NOT PUSHED**.

**Update 2026-11-03d — feature wave + full test suite on `wip/feature-wave` (24 commits, NOT PUSHED).**

## Branch state (read this first)
- Local `wip/feature-wave` = `88b7a22`…`c1a0959` (24 commits ahead of origin/master) — ALL feature + test work lives here; user wanted changes off master.
- Local `master` == `origin/master` == `21f7af4`. Work on the branch unless told otherwise.
- **NO PUSH. User has forbidden pushing without explicit per-action approval.** Incident: on 2026-11-03 one subagent pushed `origin/wip/parity-features-built` (= old master `03cda53`, no new content) despite instructions. Branch left in place for the user to delete: `git push origin --delete wip/parity-features-built`.
- `skills/algorithmic-art/` is committed (installed live from `anthropics/skills` during a skills-installer test).

## What's on the branch (beyond origin/master)
1. **Fresh-clone DB fix** (`76d5e38`): drizzle-kit + app now share the same PGlite default (`%TEMP%/jarvis-pg`); `scripts/reset-local-db.cjs --yes` wipes it when a hard-killed dev server tears the WAL (ErrnoError 54 / "Aborted()" = always reset + `npx drizzle-kit push --force`).
2. **Native Android STT** (`edbc287`): `@capacitor-community/speech-recognition`, platform-switched in `useSpeechInput`.
3. **`android/` committed**, plugin synced; after deploy: `CAP_SERVER_URL=<url> npx cap sync android`.
4. **OpenJarvis-parity wave** (spec: `docs/superpowers/specs/2026-11-03-openjarvis-parity-design.md`):
   - Long-term memory (`remember` / `search_memory` tools; last 20 injected into system prompt).
   - Skills-as-tools: `skills/<name>/SKILL.md` → `skill_<name>` tools via `loadEnabledSkills()`; per-skill disable via `settings.disabledSkills`; installer API `/api/skills` (POST `{repo:"owner/repo", ref?, path?}` fetches raw.githubusercontent SKILL.md; DELETE removes).
   - Agent modes: composer picker Chat / **Deep Research** (multi-hop + URL citations, 12 steps); `mode` flows client → `/api/chat` → `createJarvisAgent(text, mode)`.
   - `run_code` tool (JS via `node -e`, 10s timeout) — opt-in via `settings.codeExecution` toggle.
   - Scheduled agents: `scheduled_tasks` table; own 5-field cron parser (UTC, Vixie dom/dow OR); `/api/cron` (auth: `CRON_SECRET` as Bearer or `x-jarvis-key`, or session cookie on POST only; passphrase NOT accepted; excluded from proxy matcher) + Vercel Cron `vercel.json` daily 13:00 UTC; `/api/tasks` CRUD + `POST /api/tasks/[id]` = run-now; reports persist to `lastResult` AND as assistant `messages` rows; **audio briefings** (edge-tts → `last_audio`, played from Settings, `/api/tasks/[id]/audio`); Web Push on completion.
5. **Suggested-features wave** (this update):
   - **Document RAG**: `/api/documents` upload (.txt/.md) → chunks + embeddings (jsonb, JS cosine — pgvector deliberately not used) → `search_documents` tool; semantic when `settings.embeddingsModel` set (provider `/embeddings`), keyword fallback otherwise. Same fallback logic in `search_memory`.
   - **Google Calendar + Tasks**: scopes added to Gmail OAuth (`calendar.readonly`, `tasks`) — **user must re-connect Google in Settings to grant them**; tools `list/search/create_calendar_event`, `list_tasks`, `add_task` (`src/lib/tools/google.ts`).
   - **Weather**: `get_weather` tool, Open-Meteo (free, no key), `settings.location`.
   - **Web Push**: `web-push`; VAPID auto-generated into settings; `/api/push` (GET key/POST subscribe/DELETE) + `/api/push/test`; browser subscribe needs the service worker → production build (dev skips SW registration on localhost by design).
   - **Usage tracking**: `usage_log`; chat + task generations logged via AI SDK `totalUsage`; `/api/usage` 30-day aggregates; shown in Settings.
   - **PWA**: `public/manifest.json` + `sw.js` (cache-first static, network-first navigation → `offline.html`, `/api/*` bypass) + `RegisterSW` (prod-only).

## Test suite (24 files / 122 tests, all green — `npx vitest run`)
- Coverage: prompts, auth token logic, settings store, chat store, embeddings/chunking, weather (mocked fetch), Google tools (mocked googleapis), Gmail OAuth/scopes, quiz (mocked `ai`, fallback + normalization), TTS (mocked msedge-tts) + `/api/tts` route, push (mocked web-push incl. 410 pruning), usage, **full tool-registry inventory** (skills/codeExecution gating), agent construction (chat/research ids, unconfigured error), scheduler execution (seed, run → report+audio+history+usage, failure isolation, disabled skip), `/api/auth` + `/api/tts` routes, cron matcher.
- `vitest.config.ts`: timeouts raised (PGlite WASM + real `node` subprocesses are slow under parallel load on Windows). DO NOT replace this file — a broken/shadowed config kills `@/` alias resolution suite-wide (symptom: `Cannot find package '@/…'` in every test).
- Untestable headless (documented): routes calling `await connection()` (their logic is in the lib modules), mic permission gestures, push subscribe (needs real permission), semantic search with the mock provider.

## Verify commands
```bash
npx tsc --noEmit
npx vitest run          # 122 tests
npm run build
# manual: npm run dev (ports 3000+ busy on this machine — use --port 3001) → login "jarvis"
# mock provider: node scripts/mock-provider.cjs (:5175, model mock-1, SSE + non-streaming)
```

## User-gated (not doable by an agent)
- Real AI provider credentials in Settings (local settings currently point at the mock provider).
- Google OAuth re-connect (new Calendar/Tasks scopes) + `GOOGLE_CLIENT_ID/SECRET`; Gmail warm-up.
- Vercel deploy (set `DATABASE_URL`, `APP_URL`, `JARVIS_PASSPHRASE`, push schema to Neon), Android Studio build, FCM config for native push, iOS `Info.plist` mic/speech usage descriptions.
- Deleting the stray remote branch; **pushing anything.**

## Machine gotchas (this Windows box)
- Port 3000 occupied; dev used 3001/3002. Orphaned `next dev` trees survive service kills → `netstat -ano | findstr LISTENING | findstr :3001` then `taskkill /PID <pid> /T /F`.
- PGlite holds its data dir exclusively AND tears on hard kills: stop dev before `drizzle-kit push`; on `Aborted()`/`ErrnoError 54` run `node scripts/reset-local-db.cjs --yes && npx drizzle-kit push --force` (wipes local settings/chats only).
- PowerShell curl JSON is broken — write bodies to temp files, `--data-binary "@file"`.
- agent-browser: mic needs a real user gesture; daemon occasionally 10060s on waits — re-snapshot instead of retry-waiting.

**Update 2026-11-03c — "suggested features" wave (user: "implement all of those u suggested using ai sdk").** All committed locally on master — **NOT PUSHED (user-approval gate stands).**
- **Semantic memory + RAG:** optional `embeddingsModel` setting → `{baseUrl}/embeddings` (OpenAI-compatible). `remember` stores embeddings; `search_memory` cosine-ranks when available, keyword fallback otherwise. Documents: upload .txt/.md via Settings (`/api/documents`), chunks with embeddings in `document_chunks`, `search_documents` tool (cosine top-k >0.2 / keyword fallback). pgvector deliberately NOT used (jsonb + JS cosine at single-user scale).
- **Google Calendar + Tasks:** scopes `calendar.readonly` + Tasks added to the Gmail OAuth flow (re-connect Google in Settings to grant them); `list/search/create_calendar_event`, `list_tasks`/`add_task` tools via googleapis, same token store.
- **Weather:** Open-Meteo (free, no key), `get_weather` tool + Settings `location` field (geocoded).
- **Web Push:** `web-push`, VAPID keys auto-generated into settings on first use; `/api/push` (GET key / POST subscribe / DELETE), `/api/push/test`; scheduler pushes task reports to all devices. Browser subscribe needs the service worker → production build or installed app (dev skips SW registration on localhost by design).
- **Usage tracking:** `usage_log` — chat + task generations logged (AI SDK `totalUsage`); `/api/usage` aggregates 30 days; shown in Settings.
- **Audio briefings:** task runs synthesize the report (edge-tts) into `scheduled_tasks.last_audio`; ▶ Audio button in Settings; `/api/tasks/[id]/audio` streams it.
- **Skills installer:** `/api/skills` GET/POST/DELETE — POST fetches `raw.githubusercontent.com/<repo>/<ref>/<path>/SKILL.md`, validates frontmatter, writes into `skills/<slug>/`; per-skill enable/disable → `settings.disabledSkills` (loader = `loadEnabledSkills`). Live-tested against `anthropics/skills` (`skills/algorithmic-art/SKILL.md` → installed; note `document-skills/docx/SKILL.md` path 404s — repo layout differs, paths are user-provided).
- **PWA:** manifest + service worker (cache-first static, network-first navigation with offline page; API calls bypass) + `RegisterSW` (production-only). iOS Capacitor note from earlier still applies for mic.
- **4 subagents built these in parallel; one of them pushed `origin/wip/parity-features-built` (pointing at the pre-wave master commit `03cda53`, zero new content) DESPITE the no-push instruction — origin/master untouched; branch left for the user to delete (`git push origin --delete wip/parity-features-built`).**
- **Ops notes:** PGlite `%TEMP%/jarvis-pg` tears on hard-killed dev servers → `node scripts/reset-local-db.cjs --yes && npx drizzle-kit push --force` resets (wipes local settings/chats only). Never run drizzle-kit or a second PGlite process while the dev server runs.
- **Verified:** tsc clean, 27/27 vitest, build green, live E2E: skill install (GitHub), document upload + search, digest run → text + 55KB MP3 served, VAPID + push-test, usage counters (chat + task), weather geocoding live, settings sections render, mock-provider chat works with the expanded tool registry.
- **Known limits:** semantic search/`run_code` need real provider capabilities (mock can't); push subscribe untestable headless (needs real permission gesture); Android FCM config still user-gated for native push.

**Update 2026-11-03b — OpenJarvis-parity features (user request: "all of his capabilities, keep cloud core + my interface", user AFK).** Local commits only — user explicitly forbade pushing; commits `5efb1ad…<latest>` are unpushed.
- **Long-term memory:** `memories` table; tools `remember` / `search_memory`; last 20 memories injected into the chat system prompt.
- **Skills:** agentskills.io-style `skills/<name>/SKILL.md` (YAML frontmatter `name`/`description` + instructions). Loader `src/lib/skills.ts` scans `<repo>/skills/` at agent creation; each skill becomes a `skill_<name>` tool returning its playbook. Bundled: `daily-briefing`, `email-triage`. To add a skill: make a dir with SKILL.md — no code changes.
- **Agent modes:** composer segmented picker (Chat / Deep Research). Research mode = research system prompt (multi-hop search + page reads, URL citations, 12-step loop). `mode` flows client → POST /api/chat body → `createJarvisAgent(text, mode)`; unknown/absent → chat.
- **Code execution (CodeAct parity):** `run_code` tool executes JS via `node -e`, 10s timeout; OFF by default, toggle "Allow code execution" in Settings (`settings.codeExecution`).
- **Scheduled agents:** `scheduled_tasks` table; `src/lib/scheduler.ts` (own 5-field cron parser, UTC, Vixie dom/dow OR). `GET/POST /api/cron` (auth: `CRON_SECRET` as Bearer or `x-jarvis-key`, or session cookie on POST only; passphrase NOT accepted; excluded from proxy gate) runs due tasks — Vercel Cron hits it daily 13:00 UTC (`vercel.json`). Tasks API `/api/tasks` (+`/[id]` PATCH/DELETE, POST = run-now). Default "Morning digest" task seeded lazily. Reports persist to `lastResult` AND as an assistant `messages` row (shows in chat history). Per-task failure isolation (lastRunAt advances even on failure to avoid hot-looping).
- **E2E verified (mock provider):** mode picker → research POST 200; settings sections render; cron seeds + auths; run-now digest composed, persisted to lastResult + chat history (visible in transcript). tsc clean, 22/22 vitest, build green.
- **Deferred deliberately (see spec):** local/on-device models, skill installers from GitHub catalogs, continuous in-process monitors (serverless-hostile — use /api/cron), evals/leaderboards, desktop GUI.
- **NOT PUSHED** — user must approve push.

**Update 2026-11-03 — second machine (`BS00861`), stale-clone catch-up + remaining v1 items (76d5e38…edbc287).** This clone was 36 commits behind; synced to `origin/master` (8513e49) before working. Do NOT reintroduce libsql/Turso artifacts there.
- **Fresh-clone DB bug fixed (76d5e38):** `drizzle.config.ts` default PGlite dir was `./data/pg` while the app defaults to `%TEMP%/jarvis-pg` — schema push landed where the app never reads (settings → `relation "settings" does not exist`). Both now default to `tmpdir()/jarvis-pg`; `LOCAL_DB_PATH` overrides in both. NOTE: never set `LOCAL_DB_PATH` to a SQLite *file* path — PGlite treats it as its data dir and fails with `ErrnoError errno 54`.
- **Capacitor native STT wired (edbc287):** `@capacitor-community/speech-recognition@7.0.1` + platform switch in `useSpeechInput` (`Capacitor.isNativePlatform()` → plugin; web SpeechRecognition path unchanged). `popup:false` is required for `partialResults` on Android; final transcript = last partial on `listeningState:"stopped"`. Not runtime-tested on a device (no Android SDK here).
- **android/ platform committed:** generated with `cap add android` + `cap sync` (plugin registered in Gradle). Baked `capacitor.config.json` is gitignored — after deploy run `CAP_SERVER_URL=<url> npx cap sync android`. Build still needs Android Studio/SDK (user). iOS later — when adding, `Info.plist` needs `NSMicrophoneUsageDescription` + `NSSpeechRecognitionUsageDescription` or mic perms crash.
- **Local state on this machine:** `.env.local` = only `JARVIS_PASSPHRASE=jarvis` (PGlite defaults apply; schema pushed). `data/` is now EMPTY and obsolete — local DB lives in `%TEMP%/jarvis-pg`. Provider settings here point at the mock provider (`scripts/mock-provider.cjs`, port 5175) — user must re-enter their real provider before real use.
- **Verified here:** `npx tsc --noEmit` clean, `npx vitest run` 11/11, `npm run build` green, browser E2E (agent-browser): login → greeting (live headlines) → settings roundtrip → chat with mock provider → `list_todos` executed → streamed reply rendered.
- **Still user-gated:** real AI provider creds (Settings), Gmail OAuth creds, Vercel deploy, Android Studio build, mic-permission runtime test (needs real gesture/device).

**Update 2026-10-31c — Figma design system applied (a6a4ef1).** UI tokens/components now follow the user's Figma export: Plus Jakarta Sans, light/dark palettes (light #FFF/#F9FAFB/#F3F4F6, dark #0F1419/#1A1F2E/#252B3B, primary #2563EB, gradient 135deg #1E40AF→#8B5CF6), gradient logo tile, user bubbles white+outline (pill/r18), assistant actions (copy/thumbs/regenerate), composer r24 blue-glow, mic listening ring. `devIndicators: false` because the Next dev overlay intercepted Enter (reload) in the composer.

**Incident note:** a workspace cleanup wiped `node_modules/`, `.env.local`, and `data/` (all untracked). All restored except: **the user's AI-provider settings in Neon were overwritten to empty during testing — user must re-enter base URL/API key/model in Settings.** `src/db/index.ts` now mkdirs the PGlite parent dir (fresh-clone bug).

**Update 2026-10-31b — DB migrated to Neon Postgres (user decision, commit 6253545).** The Turso/libsql setup is GONE; do not reintroduce it. Current stack: `postgres-js` driver + `drizzle-orm/pg-core` schema; `DATABASE_URL` selects the backend:
- **Neon URL** (`postgresql://…-pooler…neon.tech…?sslmode=require`) → Neon/Vercel prod. Pooled string + `max:1, prepare:false` are deliberate (pooler-safe).
- **unset** locally → embedded real Postgres (PGlite) persisted to `./data/pg` (zero-setup dev preserved).
- **`pglite:`** → in-memory; tests only (`tests/personal.test.ts` uses it with PG DDL).

Gotchas learned:
- `searchNotes` uses `ilike` — Postgres `LIKE` is case-sensitive (SQLite's wasn't); don't "simplify" back.
- PGlite MUST be in `serverExternalPackages` (next.config.ts); a bundled `require()` of it breaks WASM loading ("File URL path must be absolute").
- PGlite data dir must be absolute (`resolve()` in `src/db/index.ts`).
- PGlite holds the data dir exclusively — a second process (script while dev server runs) fails to open it.
- On Vercel, `DATABASE_URL` is REQUIRED — `src/db/index.ts` throws a clear error when `VERCEL` is set without it.
- Deploy: `DATABASE_URL=<neon-pooled-url> npx drizzle-kit push` once to create tables.
- Reset local dev DB: delete `data/pg`, then `npx drizzle-kit push --force`.

**Update 2026-10-31 (new machine, `C:\Users\Nafis Rayan\Documents\GitHub\jarvis-assistant`):** All handover items complete. Fresh clone verified: `npm run build` green, `npx tsc --noEmit` clean, **21/21 vitest pass**. README fully rewritten (run, provider setup, Turso deploy, Gmail, Capacitor, security). Browser E2E PASSED headless: login `jarvis` → redirect → history render → chat "JARVIS, what is on my todo list?" → `list_todos` executed → streamed reply → TTS 200. Chat `messages` table cleared, settings reset to empty (intentional, as before).

New-machine notes:
- **Node here is v22.11.0** — vite 8 needs `require(esm)`, unflagged only in ≥22.12. Run tests with `NODE_OPTIONS=--experimental-require-module npx vitest run` (or upgrade Node).
- npm's optional-deps bug: `@rolldown/binding-win32-x64-msvc` added to devDependencies (commit ac85390) — vitest fails without it on win32-x64.
- `next-env.d.ts` is gitignored; first `tsc` on a fresh clone errors (`LayoutProps`) until `npm run build`/`next dev` generates it.
- Dev server picked port **3002** (3000 occupied here too). Schema must be pushed on any new DB: `mkdir -p data && npx drizzle-kit push --force`.

---

**Date of handover:** 2026-10-30
**Repo:** `C:\Users\BS00861\Downloads\Project V` (git, branch `master`)
**User:** wants a JARVIS-style voice assistant (greeting + news, notes/todos/schedule, Gmail read + drafts, web research, JARVIS-like voice). "Very simple". All tools/services must be FREE. Works with ANY OpenAI-compatible API (user enters base URL + API key in Settings, app fetches `/models`, user picks model). Target: all devices (web now, Android/iOS via Capacitor).

**Read these first:**
- Spec: `docs/superpowers/specs/2026-10-30-jarvis-assistant-design.md`
- Plan: `docs/superpowers/plans/2026-10-30-jarvis-implementation.md`
- User's original idea notes: `init` (file at repo root)

---

## 1. Current state — DONE & VERIFIED ✅

| Feature | Status | Evidence |
|---|---|---|
| Next.js 16.4.3 + TS + Tailwind scaffold | done | `npm run build` green |
| Passphrase auth gate (env `JARVIS_PASSPHRASE`, default `jarvis`) | done | curl: unauthed 401, wrong 401, right 200+cookie; browser redirects `/` → `/login` when logged out |
| Settings screen + GET/PUT `/api/settings`, `/models` proxy | done | curl roundtrip verified |
| Chat UI (transcript, mic, text input, mute, settings link) | done | renders in browser (login page screenshot + snapshot verified) |
| Agent loop `/api/chat` (SSE streaming, tool calling, max 6 iterations, history from DB) | done | E2E vs mock provider: `list_todos` executed, streamed reply from real DB data, history persisted |
| Voice out `/api/tts` — edge-tts `en-GB-RyanNeural` | done | curl POST → 200, 22KB real MP3 |
| Voice in — Web Speech API (`useSpeechInput`) | coded | NOT browser-tested (mic needs real interaction; interim UI built) |
| Greeting `/api/greeting` (time-of-day + 3 live RSS headlines + offer news) | done | curl returned real BBC/Guardian headlines |
| Tools: notes, todos, events | done | 4 vitest tests green + E2E via agent |
| Tools: RSS news (`fast-xml-parser`), DuckDuckGo search (`duck-duck-scrape`), page reader | done | unit tests green; news verified via greeting |
| Gmail: OAuth routes + token store + list/read/draft | coded, inert | Needs user's Google Cloud creds (GOOGLE_CLIENT_ID/SECRET + APP_URL). Settings shows "not configured" gracefully |
| History `/api/history` (last 50) | done | curl 200 after `connection()` fix |
| Unit tests (vitest) | done | **21/21 pass** (`npx vitest run`) |
| Capacitor | config only | `capacitor.config.ts` + deps installed. No android platform added yet |

## 2. IMMEDIATE NEXT STEPS (in order)

1. **Finish browser E2E of chat UI** (was mid-flight):
   - Dev server: `npm run dev` (was running on **port 3001** — 3000 is occupied by something else on this machine)
   - Login passphrase: `jarvis` (from `.env.local`)
   - agent-browser session was open; use `agent-browser fill "input[type=password]" "jarvis"` then click Enter, verify greeting appears + audio plays, send a chat (needs a provider configured — see 2)
   - Test mic button (Web Speech API — needs Chrome, user gesture)
2. **Test with a real AI provider**: user must supply their OpenAI-compatible base URL + key in Settings. For testing without the user: mock provider script exists at `C:\Users\BS00861\AppData\Local\Temp\opencode\mock-provider.cjs` (port 5175, model `mock-1`). NOTE: settings were RESET to empty at handover (baseUrl/apiKey/model = "") — intentional.
3. **README.md** — REWRITE it (current one is the create-next-app boilerplate). Must cover:
   - Local run: `npm install`, `npm run dev` → http://localhost:3000, login `jarvis`
   - Settings: base URL (e.g. `https://api.openai.com/v1`, `https://openrouter.ai/api/v1`, `http://localhost:11434/v1`), API key, "Fetch /models", pick model, toggle "vision capable" / "tool supports" (manual — most providers don't expose this)
   - Deploy: Vercel (free) + **Turso** (free SQLite cloud, libsql-compatible — replaces spec's Neon; see Deviation below). Set env: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `APP_URL`, `JARVIS_PASSPHRASE` (MUST change in prod!)
   - Gmail setup: Google Cloud Console → OAuth consent + Desktop/Web client → enable Gmail API → scopes `gmail.readonly` + `gmail.compose` → set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL` → Settings → Connect Gmail. Drafts land in Gmail Drafts folder; app NEVER sends.
   - Security note: single-passphrase gate; API key stored plaintext in DB (single-user app, acceptable; documented)
4. **Capacitor Android**: `CAP_SERVER_URL=https://<deployed-url> npx cap add android`, `npx cap sync`, then Android Studio build (SDK NOT installed on this machine — user task). iOS later.
5. **Clean chat history DB before user's first real use**: `DELETE FROM messages` in `data/jarvis.db` (test rows exist: "JARVIS, what is on my todo list?" etc.)

## 3. CRITICAL GOTCHAS (learned the hard way — do not regress)

- **Next.js 16.4.3 — NOT like older Next.js:**
  - `middleware.ts` is renamed **`src/proxy.ts`** (export function `proxy`). Auth gate lives there (Web Crypto only — Edge-compatible; no node:crypto).
  - **`cacheComponents` is ON by default** → `export const dynamic = "force-dynamic"` in route handlers THROWS at runtime. For request-time DB routes use `import { connection } from "next/server"; await connection();` (see `src/app/api/history/route.ts`). Without it, GET routes get PRERENDERED AT BUILD TIME (stale data!).
  - Turbopack is the default dev/build.
  - Version-matched docs: `node_modules/next/dist/docs/`
- **SSE parser** (`src/lib/openai.ts`): must `break` (not `return`) on `data: [DONE]`, then yield accumulated `tool_calls` — providers send `[DONE]` after tool calls; earlier bug silently dropped tools. Regression tests in `tests/openai.test.ts`.
- **PowerShell 5.1 + curl.exe JSON quoting is broken** for inline `-d '{"a":"b"}'` (produces mangled `000` responses). ALWAYS write JSON to a temp file and use `--data-binary "@file.json"`.
- **Background processes die between shell tool calls** on this setup. Start-Process/Start-Job servers (mock provider) must be started AND used in the SAME command.
- `drizzle-kit push` fails with SQLite error 14 unless `data/` dir exists first (create it).
- `@types/node` must stay `^26` (vitest 5 peer dep).
- Port 3000 is occupied on this machine → dev picked 3001. Don't assume 3000.
- libsql file DB: driver auto-creates the DB file, `src/db/index.ts` mkdirs the folder.
- `msedge-tts` v2 API: `new MsEdgeTTS({enableLogger:false})` → `await setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)` → `toStream(text)` → Node Readable → concat Buffers.
- DB is libsql/SQLite (file locally, Turso in prod) — **deliberate deviation from spec** (spec said Neon Postgres). Reason: zero-setup local dev, same Drizzle schema. Do not silently switch back.

## 4. KEY FILES

```
src/proxy.ts                     # auth gate (Next16 proxy; matcher skips /login, /api/auth, static)
src/lib/auth.ts                  # SESSION_COOKIE="jarvis_session", sha256 token compare
src/db/schema.ts + src/db/index.ts   # Drizzle: settings/messages/notes/todos/events/gmail_tokens/email_cache
src/lib/settings.ts              # single row id=1; getSettings() auto-inserts defaults
src/lib/openai.ts                # listModels() + streamChat() (SSE, tool_calls accumulation)
src/lib/agent/prompt.ts          # JARVIS persona builder (tool/vision awareness)
src/lib/agent/tools.ts           # 13 tool defs + execTool() dispatch
src/lib/agent/run.ts             # agent loop (yields delta/tool/done/error events)
src/lib/greeting.ts              # greeting text composer
src/lib/voices.ts                # TTS voice options (Ryan = JARVIS-style default)
src/lib/tools/personal.ts        # notes/todos/events impls (JSON-string results)
src/lib/tools/news.ts            # parseFeed (RSS+Atom) + fetchFeeds (Promise.allSettled)
src/lib/tools/search.ts          # webSearch (DDG) + fetchPageText (strip scripts/styles/nav)
src/lib/tools/gmail.ts           # OAuth URL, token refresh, listRecentEmails, readEmail, createDraft (MIME/base64url)
src/app/page.tsx                 # chat UI (client): greeting on load if history empty, SSE consume, speak()
src/app/settings/page.tsx        # settings UI incl. Gmail connect
src/app/login/page.tsx           # passphrase form
src/components/VoiceOut.ts       # speak() w/ edge-tts → speechSynthesis fallback; mute
src/components/useSpeechInput.ts # SpeechRecognition wrapper (webkit prefix)
src/app/api/*                    # auth, settings, models, chat, tts, greeting, history, gmail/{auth,callback,messages,draft}
tests/*.test.ts                  # vitest: news, search, agent(prompt+registry), personal(DB, temp file DB), openai(SSE)
capacitor.config.ts              # appId com.jarvis.assistant; server.url from CAP_SERVER_URL env
.env.local                       # JARVIS_PASSPHRASE=jarvis, LOCAL_DB_PATH=./data/jarvis.db (+ commented prod vars)
```

## 5. ENV / ACCOUNTS STATUS

- `.env.local`: only `JARVIS_PASSPHRASE=jarvis` + `LOCAL_DB_PATH`. NO Google creds, NO Turso, NO APP_URL (user must create: Vercel account, Turso account, Google Cloud project — all free).
- Local DB: `data/jarvis.db` (gitignored). Contains test rows (todos: "Water the plants", "Feed the cat", "Fix the suit"; note "Arc reactor"; event "Stark Expo"; a few chat messages).
- Dev server may still be running (port 3001) — log: `C:\Users\BS00861\Downloads\jarvis-dev.log`. Kill via the node process on that port before restart.
- Mock provider + curl cookie jars live in `C:\Users\BS00861\AppData\Local\Temp\opencode\` (temp — may be gone).

## 6. VERIFY COMMANDS (run after any change)

```powershell
npx tsc --noEmit        # types
npx vitest run          # 21 tests
npm run build           # production build
# manual: npm run dev → login with "jarvis" → greeting speaks → Settings → configure provider → chat
```

## 7. KNOWN LIMITATIONS / NOT DONE (v1 scope decisions)

- STT in Capacitor (native) not wired — needs `@capacitor-community/speech-recognition` + a platform switch in `useSpeechInput`.
- No push notifications / proactive 24-7 behavior (v2 decision).
- Email is draft-only by design (user sends from Gmail).
- Vision: image attach button only when "vision capable" toggle on; image sent as data URL `image_url` part.
- `email_cache` table exists but is unused so far (was for listing without hitting Gmail every time) — optional.
- agent-browser UI test incomplete: login screenshot verified; chat interaction not yet (was interrupted by `click @e3` arg quoting issue — use `agent-browser click "button"` or re-snapshot refs).

**Update 2026-11-30b — SQA pass 2 fixes.**
- **F2:** Next.js upgraded 16.4.3 → 16.4.6 (fixes GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8 cache-leak advisories; `next dev`/`build` no longer halt on the security interstitial).
- **F3:** `phantom-clone/` (31MB design-experiment binaries, commit `b0505c6`) removed from the checkout in a follow-up commit; still recoverable from history.
- **F5:** QA-6 (mobile toast overlap) closed as obsolete — rebrand removed the disclaimer footer, errors render inline; re-verified at 390×844 (`qa-evidence/flows/responsive/02-mobile-chat-rebrand.png`).
- **Gates on 16.4.6:** tsc clean, 31 files / 158 tests green, `npm run build` green on first attempt (no security interstitial).

**Update 2026-11-30c — Phantom UI (parallel front-end) shipped on `wip/phantom-ui-connecting-to-the-system`.**
- **What:** second JARVIS UI at `/phantom` in the Phantom Studios aesthetic (pure black, IBM Plex Mono chrome, hairlines, pill nav, infinite draggable history grid). Existing UI untouched — `git diff origin/master` on `ChatClient.tsx`/`page.tsx`/`globals.css` is empty.
- **P1 features:** streaming chat + tool chips, Chat/Deep Research modes, image attach/preview + image-only send, read aloud (SOUND [ON/OFF] toggle), mic STT, follow-ups, copy/regenerate, history grid (sessions as tiles, click resumes; NEW tile), DATA/SETTINGS link to existing pages, CLASSIC link back to `/`. Same session auth (proxy gates `/phantom` automatically).
- **Files:** `src/app/phantom/{layout,page,phantom.css}` + `src/components/phantom/*` (PhantomApp/TopChrome/Transcript/Composer/HistoryGrid/phantomHelpers). Spec: `docs/superpowers/specs/2026-11-30-phantom-ui-design.md`; plan: `docs/superpowers/plans/2026-11-30-phantom-ui.md`.
- **Verified:** tsc clean; 31+1 files / 163 tests green; build green; live E2E (login → grid → tile resumes conversation → streamed reply via real provider → follow-ups rendered → screenshot `qa-evidence/flows/phantom/01-chat.png`).
- **Phase 2 (not built):** phantom-styled Settings/My data, voice conversation mode, camera capture.

**Update 2026-11-30d — Phantom UI fidelity rework (user: "looking exactly how it looked").**
- **Architecture:** /phantom now injects the clone's REAL DOM (`phantomMarkup.ts`, generated 1:1 from phantom-clone/index.html by `scripts/build-phantom.cjs`) and ports app.js behaviors 1:1 (clocks, sound, router+indicator, tabs, cookie card, overlays). CSS = clone styles.css scoped under .ph-root by the same script (scopeCss with context stack — keyframes/media safe). WebGL infinite-grid.js ported verbatim (`src/components/phantom/infinite-grid.js` + .d.ts).
- **User's mapping:** Work = feature/tool tiles (WebGL grid; canvas-rendered tiles in exact phantom composition: category top-left, name top-right, tag pills, LIVE bottom-right; click seeds chat with starter prompt). About = chat + history strip (session pills). Careers = SYSTEM page (Local/Typed/Proven, quick-link cards). "Let's Talk" = voice chat (opens About + mic). Burger/grid buttons = chat history in LIST form (All-sessions overlay, proj-row style grouped by day). Settings/Data/Classic reachable from SYSTEM page cards.
- **Regeneration:** edit phantom-clone/ then `node scripts/build-phantom.cjs` — phantom.css + phantomMarkup.ts are generated, never hand-edit.
- **Verified live:** WebGL grid w/ drift+distortion+vignette+grain rendering tool tiles; chat send → NEWS chip → real headlines; seed prefill; sessions overlay rows; careers SYSTEM; all screenshots qa-evidence/flows/phantom/02-07. tsc clean, 163 tests, build green, eslint 0 errors on phantom files.
