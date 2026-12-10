# De-half-assing Implementation Plan (2026-12-10)

> **For agentic workers:** executed via subagent-driven development — one slice per subagent, strict file ownership, central integration at the end.

**Goal:** Turn the 10 "half-assed" features into properly built ones: PDF documents, reliable reminder delivery, bytea video storage, hook-triggered automations with run history, honest run_code, deduplicated chat core, media-aware backup, hardened search, stateful Telegram bridge, Gmail→RAG indexing.

**Architecture:** Single-user Next.js 16 + Drizzle. All schema changes are centralized in `src/db/schema.ts` (done upfront): `generated_videos.bytes` (bytea, additive; legacy `data` stays readable), `automation_rules.trigger_source` (nullable), new `automation_runs`, new `telegram_sessions`. App runs `drizzle-kit push` to apply; new code paths degrade gracefully if a table is missing until push (bootstrap already models this).

**Slices + ownership (strict — one owner per file):**

| Slice | Owner | Files |
|---|---|---|
| A. Video bytea | main | `src/db/schema.ts` (done), `src/lib/videogen.ts`, `src/app/api/videos/[id]/route.ts`, `scripts/backfill-video-bytes.mjs`, `tests/videogen.test.ts` |
| B. PDF documents | DocSlice | `package.json` (+`unpdf`), `src/lib/documents.ts`, `src/app/api/documents/route.ts`, `tests/documents.test.ts` |
| C. Automations hooks+history | AutoSlice | `src/lib/automations.ts`, `src/lib/hooks.ts`, `src/app/api/data/automations/route.ts` (or new runs route), `src/components/os/data/AutomationsSection.tsx`, `tests/automations.test.ts` (new), `tests/data.test.ts` |
| D. Telegram memory | TeleSlice | `src/app/api/telegram/route.ts`, `tests/telegram.test.ts` |
| E. Gmail→RAG | MailSlice | `src/lib/tools/gmail.ts`, `src/lib/chat-tools.ts` (sync tool only), `tests/gmail.test.ts` |
| F. Backup media | BackupSlice | `src/lib/backup.ts`, `src/app/api/backup/route.ts` (size gate), `src/components/os/settings/sections/BackupSection.tsx` (hint), `tests/backup.test.ts` |
| G. Search hardening | SearchSlice | `src/lib/tools/search.ts`, `tests/search.test.ts` |
| H. Cron workflow | CronSlice | `.github/workflows/cron.yml` (new), `tests/cron.test.ts` (if needed) |
| I. Chat core dedupe | main | `src/lib/chat-sessions.ts`, `src/components/basic/ChatClient.tsx`, `src/components/os/hooks/useOsChat.ts` |
| J. Docs + honesty pass | main | `README.md`, `src/lib/chat-tools.ts` (run_code description), `USER_GUIDE.md` if needed |

**Cross-cutting rules for every slice:**
- Tests: extend the slice's test file with real behavior coverage (red-green where fixing a bug); DDL for new tables/columns added to the test file's DDL block.
- Graceful degradation: new-table reads wrapped so missing table (pre-push) doesn't 500 — return empty/best-effort, matching bootstrap's degradation pattern.
- No README/docs edits (main owns docs); return a 2-3 line doc note instead.
- No `git` commands. No commits.
- Timeouts on all new fetches (`AbortSignal.timeout`); `Promise.allSettled` for multi-item fan-out; CAS claims for anything cron-triggered.

**Integration gate (main, after all slices):** full `npm run check` (typegen+tsc, eslint, vitest) must pass; targeted suites re-run per slice; smoke via dev server where UI changed; then docs pass (README: reliable-cron section, video push note, telegram memory note, backup coverage note, PDF support note, run_code limits).

**Non-goals:** collapsing the /basic and /os UIs into one (logic dedupe only this pass); image storage bytea migration (same disease, follow-up); email *sending* (stays draft-only by design).
