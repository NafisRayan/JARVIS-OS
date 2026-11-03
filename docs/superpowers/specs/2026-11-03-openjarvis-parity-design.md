# OpenJarvis-Parity Features — Design

**Date:** 2026-11-03 · **Decision source:** user request "all of his AI capabilities, keep cloud-API core and my interface, no push"

Keep: cloud AI core (AI SDK v7 `ToolLoopAgent`, any OpenAI-compatible provider), existing Gemini-style UI. Add OpenJarvis capabilities that fit a hosted Next.js single-user app.

## In scope (this build)

1. **Long-term memory** (OpenJarvis `memory.md` parity)
   - `memories` table (content, source, createdAt).
   - Tools: `remember(content)`, `search_memory(query)` (ilike).
   - Recent memories (last 20) injected into the system prompt every turn.

2. **Skills as tools** (OpenJarvis skills; agentskills.io-style format)
   - `skills/<name>/SKILL.md`: YAML frontmatter (`name`, `description`) + markdown instructions.
   - Loader scans `skills/` at agent creation; each skill becomes tool `skill_<name>` returning its instructions for the model to follow.
   - Bundled: `daily-briefing` (how to compose a spoken briefing), `email-triage`.

3. **Agent modes** (OpenJarvis `simple` / `deep_research` / CodeAct parity)
   - Composer mode picker: **Chat** | **Deep Research**.
   - Research: system prompt requiring multi-hop search + read_web_page, citations with URLs, `stepCountIs(12)`.
   - `run_code` tool (CodeAct parity): executes JavaScript via `node -e`, 10s timeout. Opt-in via new `codeExecution` settings toggle (off by default — arbitrary code execution).

4. **Scheduled agents** (OpenJarvis `morning_digest` / `monitor_operative` parity)
   - `scheduled_tasks` table: name, kind (digest|monitor), cron, prompt override, enabled, lastRunAt, lastResult.
   - Runner executes due tasks: gathers data via existing tools, LLM-composes the report, result saved both to `lastResult` and as an assistant `messages` row (appears in chat history).
   - `GET/POST /api/cron` (passphrase-protected) — Vercel Cron or any external scheduler hits it; `vercel.json` ships a daily 13:00 UTC schedule. In-process timers deliberately avoided (serverless-hostile).
   - Settings UI section: list tasks, enable/disable, edit prompt, "Run now".

## Out of scope (deferred, recorded deliberately)

- On-device/local model execution (user explicitly keeps cloud core).
- Skill *installers* from GitHub/Hermes/OpenClaw catalogs (local `skills/` dir only for now).
- Continuous in-process monitoring loop (serverless-hostile; monitor = scheduled task with memory).
- Energy/FLOPs evals, leaderboards (research framework concerns).
- Desktop GUI (Capacitor Android already covers mobile).

## Testing

- Unit: memory tools (PGlite), skills loader (fixture dir), cron due-calculation.
- E2E: mock provider chat with mode param; manual verification of digest run-now against mock provider.
