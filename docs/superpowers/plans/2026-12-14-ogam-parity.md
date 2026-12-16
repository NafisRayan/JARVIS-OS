# OGAM Parity Blueprint (2026-12-14, rev 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Each phase can ship on its own. P1 must land first; after that, P2–P9 are loosely coupled (see "Phase order").

**Goal:** Give JARVIS every tool and user-facing feature of Off Grid AI (`github.com/off-grid-ai/OGAM`), Pro tier included, adapted to a single-user Next.js assistant on cloud providers.

**Scope change (rev 2):** Local/on-device model setup is moved out → `docs/superpowers/future/local-models.md`. That covers Docker Ollama, LAN discovery, model download manager, catalog/RAM picks, in-tab WebGPU, and local image/video. Everything else OGAM has is **in scope**. Native-phone features are adapted to web equivalents, for example Scribe → writing tools + PWA share target, and Mesh sync → server-backed device inbox + QR pairing.

**Architecture:** Same stack, no framework changes. New features land as Drizzle tables + `src/lib/*` logic + `/api/*` routes + shared UI in `src/components/chat` wired into both skins (`/os`, `/basic`). Agent tools register in `src/lib/chat-tools.ts`. Approval-gated tools use AI SDK 7 `toolApproval`; `needsApproval` is deprecated, see `node_modules/ai/docs/03-agents/06-tool-approvals.mdx`.

**Tech Stack (already installed):**
- Next.js 16.4 (App Router, cacheComponents), React 19.3.
- AI SDK 7: `ai`, `@ai-sdk/react`, `@ai-sdk/openai-compatible`, `@ai-sdk/mcp`.
- Drizzle + PGlite/Neon, vitest 3, Tailwind 4, kokoro-js, transformers.js Whisper worker, web-push, Capacitor 8, lucide-react.

**Spec:** This document is both spec and plan. Sources:
- §1: our features, from README, AGENT_HANDOVER and code.
- §2: OGAM features, checked against their source at HEAD by a research subagent on 2026-12-14. Pro features live in a private package, so they are specified here from OGAM's docs and UI seams.

---

## 0. Git catch-up

226 commits:
1. **Oct 30:** core JARVIS (chat, TTS, notes/todos/events, Gmail drafts, search).
2. **Nov 3–4:** OpenJarvis parity wave (memory, skills, scheduled agents, push, PWA, RAG, usage, deep research, quiz, run_code, reminders, image gen, Telegram, hooks, automations, backup, My data).
3. **Nov 5–30:** Neon Noir → Phantom UI (`/os`); Kokoro TTS; video gen; attachments.
4. **Dec 1–2:** SSRF guard everywhere.
5. **Dec 10:** "de-half-ass" (PDF docs, bytea video, hook automations + runs, Telegram memory, Gmail→RAG, cron workflow).
6. **Dec 11–14 (current branch):** CSRF + rate limits, video cache, JSON docs, `/basic` modularised, QuizPlayer shared, non-vision image stripping, submit guard, qa-audit.

## 1. Current JARVIS features

| Area | Features |
|---|---|
| Chat core | One OpenAI-compatible provider, `/models` fetch, vision/tool toggles. Agent loop: Chat (6 steps) and Deep Research (12 steps, cited). Greeting + headlines, follow-up chips (`/api/followups`), new chat + undo, image attachments, submit guard, chat sharing, history search + export |
| Voice | Web Speech / native Capacitor STT / in-tab Whisper / Groq STT. Kokoro TTS (6 voices), auto-speak, read-aloud |
| Tools (31) | news, web_search, read_web_page, weather, Google Calendar ×3, Google Tasks ×2, search_documents, notes ×2, todos ×3, events ×2, Gmail ×4 (list/read/draft/sync), make_quiz, remember, search_memory, set_reminder, create_schedule, generate_image, generate_video, check_video, search_history, run_code |
| Knowledge | Long-term memory, RAG docs (txt/md/json/pdf), skills (`SKILL.md`, GitHub install) |
| Automation | Scheduled digests/monitors + MP3, reminders, automation rules (cron + webhook, run history), incoming hooks, Telegram bridge, Web Push, `/api/cron` |
| Media | Image gen (programmatic SVG or provider), video gen (provider `/videos`) |
| Platform | `/os` + `/basic` UIs, passphrase auth, CSRF, rate limit, SSRF guard, PWA, Capacitor Android shell, backup/restore, usage tracking |

## 2. Gap matrix: every OGAM tool and feature

✅ have · 🟡 partial · ❌ missing · 🔮 deferred to local-models doc · ⛔ not applicable

**Tools**

| OGAM tool | JARVIS | Task |
|---|---|---|
| `web_search` (Brave / Tavily keys / paired server) | 🟡 DDG only | 4.2 |
| `read_url` | ✅ `read_web_page` | — |
| `search_knowledge_base` | ✅ `search_documents` (project scoping in 3.1) | 3.1 |
| `calculator` (parser, no eval) | ❌ | 4.1 |
| `get_current_datetime` | ❌ | 4.1 |
| `get_device_info` | ❌ | 4.1 |
| Calendar tools with draft-then-approve (Pro) | 🟡 create without approval | 4.5 |
| Email tools with draft-then-approve (Pro) | 🟡 draft only, no send | 4.5 |
| MCP servers + OAuth (Pro) | ❌ | 4.4 |
| `generate_video` | ✅ provider | — |
| `make_film` (Pro) | ❌ | 5.2 |
| Image generation tool + intent detection | 🟡 tool, no intent routing | 5.1 |
| Embedding tool router + capability preflight | ❌ | 4.3 |

**Features**

| OGAM feature | JARVIS | Task |
|---|---|---|
| Multiple remote servers (OpenAI-compat / Ollama), per-server capabilities | ❌ | 1.1 |
| Model failure card, "try a smaller model" offer, advice cards, loading tips | ❌ | 1.2 |
| Thinking blocks | ❌ | 2.3 |
| Generation meta (TTFT, tok/s, tokens, % context, where it ran) | ❌ | 2.2 |
| Generation sliders | ❌ | 2.1 |
| Edit + regenerate + version switcher, queue while generating, action menu | ❌ | 2.4 |
| Context compaction | ❌ | 2.5 |
| Next-message suggestion | ✅ | — |
| Share card (reply as image) | ❌ | 2.6 |
| Chat list options, swipe-to-delete, hardware-keyboard Enter/shortcuts | 🟡 | 2.7 |
| Projects (system prompt, scoped chats, KB, paste note, doc preview) | ❌ | 3.1, 3.2 |
| Custom personas with memory (Pro) | ❌ | 3.3 |
| Image: prompt enhancement, style presets, restyle, gallery, live preview, safety filter | 🟡 | 5.1 |
| Remote image generation | ✅ | — |
| Whisper model picker, language picker, hold/tap/auto/hands-free | 🟡 | 5.3 |
| Camera input to vision models | 🟡 file only | 5.4 |
| Chat attachments: PDF, code, data files | ❌ | 5.4 |
| Media share/export | 🟡 | 5.5 |
| Kokoro TTS voice mode (Pro) | ✅ | — |
| Scribe "Improve text" from any app (Pro) | ❌ | 6.1, 6.2 |
| Personal Mesh: pairing by code/QR, clipboard + screenshot sharing, paired-computer search (Pro) | ❌ | 7.1, 7.2 |
| Passphrase lock + failed-attempt lockout | 🟡 throttle | 8.1 |
| Keys protected at rest | ❌ plaintext | 8.1 |
| App lock / biometric unlock | ❌ | 8.2 |
| Debug logs, problem report, device info screen | ❌ | 8.3 |
| Storage breakdown + orphan cleanup | ❌ | 8.4 |
| Onboarding, "What you use" picks, checklist, Guide + Ask | ❌ | 8.5 |
| Light/dark theme | ❌ dark only | 9.1 |
| 25+ UI languages | ❌ | 9.2 |
| Wide/tablet two-column layout | ✅ (`/os`, `/basic` two-pane) | — |
| On-device LLM/STT/diffusion/video, model downloads, RAM picks, NPU backends, KV cache, engine packs | — | 🔮 |
| Pro checkout/licence, in-app store review, PostHog analytics | — | ⛔ single owner, nothing to sell; usage tracking already local |

## Global Constraints

- Node `>=22.12`. Before writing AI code, read `node_modules/ai/docs/`. Before writing Next code, read `node_modules/next/dist/docs/` (AGENTS.md).
- cacheComponents is on. Never use `export const dynamic = "force-dynamic"`. GET routes call `await connection()`.
- Schema changes go only in `src/db/schema.ts`; apply with `npx drizzle-kit push`. When a new table is missing, reads return empty (pattern from `src/lib/bootstrap.ts`). Add new tables to the backup allowlist in `src/lib/backup.ts`, excluding secrets.
- Every user- or provider-controlled fetch goes through `safeFetch` (`src/lib/safe-fetch.ts`) and uses `AbortSignal.timeout`.
- Every user-facing feature ships in both `/os` and `/basic`. Shared logic goes in `src/lib` or `src/components/chat`.
- Every new tool gets a `TOOL_LABELS` entry (`src/lib/chat-sessions.ts`) and a `chat-tools.test.ts` case.
- Actions with side effects on external accounts (send email, create calendar event or task, MCP tools marked write) need user approval in the chat UI. This keeps the existing rule that JARVIS never sends without the owner.
- Add a new dependency only where a task names it.
- Do not push. Commit per task on a branch off `master`.
- `npm run check` must be green at the end of every task.

## Review Focus

1. **Approval card abandoned:** the user navigates away or starts a new chat with an approval pending. The action never runs. On return, the card shows "expired" and does not auto-approve. Test in 4.5.
2. **Provider switched mid-conversation to one without tools or vision.** Tools are omitted, images are stripped with a visible note, and the request does not 400. Test in 1.1.
3. **Regenerate or edit while streaming or queued.** Regenerate is disabled until the stream ends. Queued messages send FIFO exactly once. Test in 2.4.
4. **Long chats on small-context models.** Compaction runs before the request, not after the provider's 400. Test in 2.5.
5. **Paired device lost or stolen.** Revoking it in Settings kills its session cookie at once. Inbox items are not readable without a session. Test in 7.1.

---

## P1: Providers & reliability

### Task 1.1: Provider profiles
**Files:**
- Modify: `src/db/schema.ts` (`providers` table; `settings.activeProviderId int null`), `src/lib/ai.ts`, `src/lib/settings.ts`, `src/lib/embeddings.ts`, `src/lib/imagegen.ts`, `src/lib/videogen.ts`, `src/app/api/models/route.ts`
- Create: `src/lib/providers.ts`, `src/app/api/providers/route.ts`, `src/components/os/settings/sections/ProvidersSection.tsx` (+ basic skin)
- Test: `tests/providers.test.ts`

**Interfaces (produces):**
- `providers { id serial, name, kind enum["openai","openrouter","ollama","groq","other"], baseUrl, apiKey, model, embeddingsModel, imageModel, videoModel, visionCapable bool, toolCapable bool, reasoningCapable bool, contextWindow int default 8192, params jsonb default '{}', createdAt }`
- `getActiveProvider(): Promise<Provider>`: if the table is empty, falls back to a virtual provider built from the legacy `settings` fields.
- `setActiveProvider(id: number): Promise<void>`
- `getChatModel()` keeps its name and reads the active provider.

- [ ] **Step 1: Failing tests:**
  - `falls back to legacy settings when table empty`
  - `setActiveProvider changes baseUrl used by getChatModel`
  - `toolCapable=false → buildTools returns {}`
  - `visionCapable=false → image parts stripped with note`
  - `GET /api/providers masks apiKey`
- [ ] **Step 2:** `npx vitest run tests/providers.test.ts` → FAIL.
- [ ] **Step 3:** Implement and rewire the 5 consumers. Keep the legacy columns for backup compatibility.
- [ ] **Step 4: UI:** profile list with an active radio button and an add/edit form. The "kind" preset fills the base URL. Add a quick-switch dropdown to the composer header in both UIs.
- [ ] **Step 5:** `npm run check` → PASS. Commit `feat: provider profiles`.

### Task 1.2: Failure handling, advice cards, loading tips
**Files:**
- Modify: `src/app/api/chat/route.ts`
- Create: `src/components/chat/AdviceCard.tsx`, `src/lib/advice.ts`
- Test: `tests/advice.test.ts`

**Interfaces:**
- `classifyProviderError(e): "unreachable"|"auth"|"rate_limit"|"context_overflow"|"model_not_found"|"unknown"`
- `adviceFor(kind, provider, otherProviders): { title: string; body: string; action?: { label: string; switchToProviderId?: number } }`
  - Overflow → "Start a new chat or switch to a larger-context profile".
  - Rate limit → offer the other profile (OGAM's "smaller model offer", adapted).
- Loading tips: rotating one-liners shown while waiting for the first token if it takes more than 2 s. The source is a `TIPS: string[]` constant listing JARVIS features.

- [ ] Tests:
  - 401 → `auth`; ECONNREFUSED → `unreachable`; a provider 400 containing "context length" → `context_overflow`.
  - Chat route returns a JSON error (not an empty stream) before the first token.
- [ ] Implement, check, commit.

## P2: Chat engine

### Task 2.1: Generation parameters
**Files:** `src/app/api/chat/route.ts`, `src/components/chat/GenerationParams.tsx`. **Test:** `tests/chat-params.test.ts`.
- `type GenParams = { temperature?: number; topP?: number; maxOutputTokens?: number; seed?: number; presencePenalty?: number; frequencyPenalty?: number }`. Stored in `providers.params` and passed to `streamText`.
- [ ] Tests:
  - Params reach `streamText` (mock).
  - Temperature is clamped to [0,2] and topP to [0,1].
- UI: sliders in a composer popover with a "Reset to defaults" button. Commit.

### Task 2.2: Generation meta
**Files:** `src/lib/gen-meta.ts`, `src/app/api/chat/route.ts`, `src/components/chat/GenerationMeta.tsx`. **Test:** `tests/gen-meta.test.ts`.
- `computeMeta({startMs, firstTokenMs, endMs, inputTokens, outputTokens, contextWindow, providerName, model}): { ttftMs; tokPerSec; outputTokens; contextPct; ranOn }`
  - `tokPerSec = outputTokens / ((endMs-firstTokenMs)/1000)`, 1 decimal. Zero duration → 0.
  - Send through `toUIMessageStreamResponse({ messageMetadata })` (`node_modules/ai/docs/04-ai-sdk-ui/25-message-metadata.mdx`). Persist it in `parts`.
- Copy: `"18.2 tok/s · first word 0.42s · 312 tokens · 41% context · OpenRouter (gemma-4-26b)"`. Collapsed under each reply.
- [ ] Tests: math, the zero-duration guard, and contextPct capped at 100. Commit.

### Task 2.3: Thinking blocks
**Files:** `src/components/chat/ThinkingBlock.tsx`, both message lists, `src/lib/ai.ts`, `src/lib/speech.ts`. **Test:** `tests/thinking.test.ts`.
- Render `reasoning` parts collapsed as "Thought for 4.1s".
- When `reasoningCapable`, wrap the model in `extractReasoningMiddleware({ tagName: "think" })`.
- TTS never speaks reasoning.
- [ ] Tests:
  - The middleware is applied only when the flag is set.
  - `speakableText(parts)` excludes reasoning.
- Commit.

### Task 2.4: Edit, regenerate, versions, queue, action menu
**Files:**
- Modify: `src/db/schema.ts` (`messages.variantOf int null`, `messages.selected bool default true`), `src/lib/chatStore.ts`, `src/lib/chat-sessions.ts`, `useOsChat.ts`, basic `ChatClient`
- Create: `src/components/chat/VersionSwitcher.tsx`, `src/components/chat/MessageActions.tsx`
- Test: `tests/chat-versions.test.ts`

**Behaviour:**
- `regenerate(id)` adds a variant row. The switcher shows `‹ 2/3 ›`. Only the selected variant feeds later context.
- `editUserMessage(id, text)` branches. The old branch is kept as a variant.
- Queue: the composer stays live while streaming. `pendingQueue: string[]` flushes FIFO in `onFinish`.
- Action menu: copy, read aloud, regenerate, edit, share card, delete, "save to note".

- [ ] Tests:
  - Context uses the selected variant only.
  - Regenerate is disabled while `status==="streaming"`.
  - A queue of 3 sends 3 requests, in order, exactly once.
- Commit.

### Task 2.5: Context compaction
**Files:** `src/lib/compaction.ts`, `src/app/api/chat/route.ts`. **Test:** `tests/compaction.test.ts`.
- `estimateTokens(text) = ceil(chars/4)`
- `compactIfNeeded(messages, contextWindow, summarize)`: above 70 % of the window, keep the last 6 messages verbatim and add one system message: `"Earlier conversation summary: …"`. Cache the summary by the last compacted message id.
- [ ] Tests:
  - No-op under the threshold.
  - Shape is correct over the threshold.
  - `summarize` is called once across 2 requests.
- Commit.

### Task 2.6: Share card
**Files:** `src/components/chat/ShareCard.tsx`, `src/lib/share-card.ts`. **Test:** `tests/share-card.test.ts`.
- Render the Q + A to `<canvas>` (dark brand card, JARVIS mark, max 1200×1500, text wrapped and truncated with "…"). Use `navigator.share({ files })` when available; otherwise download a PNG. No new dependency.
- [ ] Tests: `wrapLines(text, maxWidth, measure)` is pure. Truncation happens at the line limit. Commit.

### Task 2.7: Chat list UX + keyboard
**Files:** sidebar / conversation list components (both UIs), `src/hooks/useShortcuts.ts`. **Test:** `tests/shortcuts.test.ts`.
- Per-chat menu: rename, pin, move to project, export, delete (with undo).
- Swipe left to delete on touch (pointer events, 80 px threshold).
- Shortcuts: `Enter` send, `Shift+Enter` newline, `Ctrl+K` new chat, `Ctrl+/` focus composer, `↑` edit last message, `Esc` stop generation.
- [ ] Tests: key mapping is pure. Commit.

## P3: Projects & personas

### Task 3.1: Conversations + projects schema
**Files:** `src/db/schema.ts`, `src/lib/projects.ts`, `scripts/backfill-conversations.mjs`. **Test:** `tests/projects.test.ts`.
- Tables:
  - `projects { id, name, systemPrompt, providerId null, personaId null, createdAt }`
  - `conversations { id, projectId null, title, pinned bool, createdAt, updatedAt }`
- Columns: `messages.conversationId null`, `documents.projectId null`.
- Backfill: run legacy rows through `groupSessions` → conversations.
- `getConversationContext(conversationId) → { systemPrompt, providerId, personaId, documentScope }`
- [ ] Tests:
  - The project prompt goes after the base prompt.
  - `search_documents` in a project covers project docs + global docs.
  - Null project behaves as before.
- Commit.

### Task 3.2: Projects UI + paste note + document preview
**Files:** `src/app/api/projects/route.ts`, `src/app/api/documents/[id]/route.ts` (GET text preview), `ProjectsSection` (both skins), and a project-grouped conversation list.
- [ ] Tests: CRUD; paste note → `.md` document with `projectId`; preview returns the first 20 KB. Commit.

### Task 3.3: Personas with memory
**Files:** `src/db/schema.ts` (`personas { id, name, avatar text, systemPrompt, ttsVoice, providerId null, memoryScope enum["shared","own"] }`, `memories.personaId null`), `src/lib/personas.ts`, `src/lib/tools/memory.ts`, `PersonasSection` (both skins). **Test:** `tests/personas.test.ts`.
- The active persona is chosen per conversation (inherited from the project).
- With an `own` scope, `remember`/`search_memory` read and write only that persona's memories. A `shared` scope uses the global ones.
- The persona's voice overrides `ttsVoice`.
- JARVIS is the built-in default persona and cannot be deleted.
- [ ] Tests:
  - Own-scope memories are isolated.
  - The voice override is applied.
  - Deleting a persona falls back to JARVIS.
- Commit.

## P4: Tools

### Task 4.1: calculator, get_current_datetime, get_device_info
**Files:** `src/lib/tools/utility.ts`, `src/lib/chat-tools.ts`. **Test:** `tests/utility-tools.test.ts`.
- `calculate(expr: string): number`: recursive-descent parser. Supports `+ - * / % ^`, parentheses, unary minus, `sqrt sin cos tan log ln abs round floor ceil`, `pi e`. **No `eval`/`Function`.**
- `get_current_datetime({ timezone? })`: ISO time, weekday and tz. Defaults to the location tz.
- `get_device_info()`: server OS/RAM/CPU plus the client UA, screen and battery (when sent in the request body), and the active provider and model. No secrets.
- [ ] Tests:
  - `"2+3*4"→14`, `"(2+3)*4"→20`, `"2^10"→1024`, `"-3^2"→-9`, `"sqrt(16)"→4`.
  - `"process.exit()"` throws `"Unexpected token"`.
  - Device info contains no `apiKey`.
- Commit.

### Task 4.2: Search providers
**Files:** `src/db/schema.ts` (`settings.searchProvider` enum `["ddg","brave","tavily"]` default `ddg`, `settings.searchApiKey`), `src/lib/tools/search.ts`. **Test:** extend `tests/search.test.ts`.
- Brave: `GET https://api.search.brave.com/res/v1/web/search?q=` with header `X-Subscription-Token`.
- Tavily: `POST https://api.tavily.com/search`.
- Any error falls back to DDG.
- [ ] Tests: selection, header, and fallback on 429. Commit.

### Task 4.3: Tool router + preflight
**Files:** `src/lib/tool-router.ts`, `src/app/api/chat/route.ts`. **Test:** `tests/tool-router.test.ts`.
- `selectTools(userText, tools, budget): string[]`:
  - Uses cached embeddings of tool descriptions and cosine similarity against the request.
  - Always keeps `remember`, `search_memory`, `web_search`, `get_current_datetime`.
  - Budget is 12 when `contextWindow ≤ 8192`, otherwise all tools.
  - Without an embeddings model, falls back to keyword matching.
- Preflight: `!toolCapable` → no tools. Log this once per provider.
- [ ] Tests:
  - At most 12 tools on small context.
  - "weather in Dhaka" ranks `get_weather` in the top 3.
  - The keyword fallback works.
- Commit.

### Task 4.4: MCP client + OAuth
**Files:** `src/db/schema.ts` (`mcp_servers { id, name, transport enum["http","sse"], url, headers jsonb, oauth jsonb null, enabled bool, writeTools text[] }`), `src/lib/mcp.ts`, `src/app/api/mcp/oauth/callback/route.ts`, `McpSection` (both skins). **Test:** `tests/mcp.test.ts`.
- Use `createMCPClient` from `@ai-sdk/mcp` (read `node_modules/ai/docs/mcp`, then confirm its OAuth `authProvider` API).
- Tools are namespaced `mcp_<server>_<tool>`.
- Clients close in `onFinish`.
- No stdio transport (serverless).
- Tools listed in `writeTools` go through approval (4.5).
- The OAuth state cookie follows the Gmail flow pattern.
- [ ] Tests:
  - Tools merge with their namespace.
  - A disabled server is skipped.
  - A connect failure shows the chip "MCP 'x' unavailable" and the chat continues.
  - `writeTools` are flagged for approval.
- Commit.

### Task 4.5: Draft-then-approve actions
**Files:** `src/lib/chat-tools.ts`, `src/lib/tools/gmail.ts` (new `send_email`, scope `gmail.send` added to the OAuth request), `src/lib/tools/google.ts`, `src/components/chat/ApprovalCard.tsx` (both UIs). **Test:** `tests/approvals.test.ts`.
- `toolApproval` (AI SDK 7) applies to: `send_email`, `create_calendar_event`, `add_task`, and MCP `writeTools`.
- The card shows the exact payload (to/subject/body; title/time) with Approve, Edit and Deny buttons. Edit lets you change fields before approving.
- `create_email_draft` stays unapproved, because a draft is harmless.
- Pending approvals expire after 30 min or on a new chat. Expired cards render as "expired".
- Telegram has no approval UI, so approval-gated tools are excluded there.
- [ ] Tests:
  - A gated tool does not execute without approval.
  - Deny → the model gets "User declined".
  - An expired approval never executes.
  - Telegram tool set excludes the gated tools.
- Commit.

## P5: Media & input

### Task 5.1: Image studio
**Files:** `src/lib/imagegen.ts`, `src/lib/image-styles.ts`, `src/lib/content-safety.ts`, `src/lib/intent.ts`, `src/app/api/images/route.ts` (list/delete), `src/components/chat/Gallery.tsx` (Data view in both UIs). **Test:** extend `tests/imagegen.test.ts`.
- `enhancePrompt(prompt, style?)`: one `generateText` call, at most 120 words. On/off setting `imageEnhance` (default on).
- `STYLE_PRESETS: Record<string,string>`: photo, cinematic, anime, watercolor, pixel, line-art, 3d-render, sketch.
- `detectImageIntent(text): boolean`:
  - The regex route catches "draw / generate an image / picture of".
  - If the regex misses and the model is tool-capable, let the tool call decide.
  - Used for a composer hint chip: "Generate image?".
- Safety: blocklist on the prompt (setting `imageSafety` default on). A blocked prompt returns a refusal before any fetch.
- Gallery: grid, lightbox, download, delete, "Restyle" (same prompt with a new preset), "Use as input" (attach to chat).
- [ ] Tests:
  - The enhanced prompt is used.
  - A blocked word triggers zero fetches.
  - The list paginates.
  - Restyle keeps the base prompt.
- Commit.

### Task 5.2: make_film tool
**Files:** `src/lib/film.ts`, `src/lib/chat-tools.ts`, `src/db/schema.ts` (`films { id, title, scenes jsonb, status, createdAt }`), `src/components/chat/FilmPlayer.tsx`. **Test:** `tests/film.test.ts`.
- `make_film({ idea, scenes?: 2..6 })`:
  1. LLM writes a storyboard: `[{ prompt, durationSec }]`.
  2. Each scene runs through the existing videogen job pipeline.
  3. The film row tracks clip ids.
- The player plays clips back to back (no ffmpeg stitching).
- Requires `videoModel`. Without one, it returns an explanation.
- A credit warning appears in the tool description, and the tool goes through approval (4.5), because it spends provider credits.
- [ ] Tests:
  - Storyboard parsing is clamped to 2–6 scenes.
  - Scene failures are isolated (`Promise.allSettled`).
  - Approval is required.
- Commit.

### Task 5.3: STT picker, language, recording modes
**Files:** `public/whisper-worker.js`, `src/hooks/useWhisper.ts`, `src/hooks/useSpeechInput.ts`, settings (`sttModel` enum `["whisper-tiny","whisper-base","whisper-small"]`, `sttLanguage` default `"en"`, `micMode` enum `["hold","tap","auto","handsfree"]`). **Test:** `tests/stt-settings.test.ts`.
- The worker loads `onnx-community/whisper-<size>` with the chosen language. Web Speech uses `recognition.lang`.
- Modes:
  - Hold: push to talk.
  - Tap: toggle.
  - Auto: the silence endpoint ends the turn.
  - Hands-free: auto + reopen the mic after TTS ends.
- [ ] Tests: settings validation and the worker message shape. Manual: 3-turn hands-free loop. Commit.

### Task 5.4: Camera + file attachments
**Files:** composers (both UIs), `src/lib/attachments.ts`, `src/app/api/chat/route.ts`. **Test:** `tests/attachments.test.ts`.
- Camera: `<input type="file" accept="image/*" capture="environment">`. Works in Capacitor and mobile browsers.
- Files: pdf, txt, md, json, csv and code up to 2 MB.
  - Text is extracted (reusing the `unpdf` path in `src/lib/documents.ts`) and injected as `"[Attached: name]\n…"`, truncated to 25 % of the context window.
  - "Save to knowledge" adds the file to the project or global KB.
- [ ] Tests: PDF injection, oversize rejection, truncation. Commit.

### Task 5.5: Media export/share
- `?download=1` on `/api/images/[id]` and `/api/videos/[id]` sets `Content-Disposition: attachment`.
- A share button uses `navigator.share({ files })` with download as the fallback.
- Test: the header is present. Commit.

## P6: Writing tools (Scribe equivalent)

### Task 6.1: Improve-text engine + in-app UI
**Files:** `src/lib/writing.ts`, `src/app/api/writing/route.ts`, `src/components/chat/WritingToolbar.tsx`. **Test:** `tests/writing.test.ts`.
- `rewrite(text, mode): Promise<string>`, where `mode ∈ ["improve","fix_grammar","shorter","longer","formal","casual","bullet_points","translate:<lang>"]`. Returns only the rewritten text: no preamble, and wrapping quotes are stripped.
- UI: a toolbar on composer text selection. "Improve" also appears in the message action menu and on a standalone `/os#/write` scratchpad: paste, choose a mode, copy the result, with diff highlight.
- [ ] Tests:
  - Each mode maps to its prompt.
  - Wrapping quotes are stripped.
  - Text over 20 k chars is rejected.
- Commit.

### Task 6.2: System-wide entry points (no Android SDK needed)
**Files:** `public/manifest.json` (`share_target` → `POST /share` multipart: text, url, files), `src/app/share/route.ts`, `src/app/share/page.tsx`.
- Sharing text from any Android app opens JARVIS with "Improve / Ask / Save to note / Save to inbox".
- Shared images go to chat as attachments.
- Desktop gets a bookmarklet on the Settings page that sends the selection to `/share`.
- **Deferred:** native `PROCESS_TEXT` text-selection menu entry. That needs Android SDK + Java and is noted in the local-models future doc's open questions.
- [ ] Tests: the share route parses multipart text/url/file and redirects with an id. Commit.

## P7: Cross-device (Personal Mesh equivalent)

### Task 7.1: QR / code pairing
**Files:** `src/db/schema.ts` (`devices { id, name, ua, sessionHash, createdAt, lastSeen }`, `pair_codes { code, expiresAt }`), `src/lib/devices.ts`, `src/app/api/pair/route.ts`, `src/app/pair/[code]/page.tsx`, `DevicesSection` (both skins). **Test:** `tests/pairing.test.ts`.
- A logged-in device creates a 6-digit code (TTL 120 s, single use) and shows a QR of `${APP_URL}/pair/<code>`.
- The new device opens the link → gets a session cookie and a `devices` row.
- The Devices list shows last seen and has Revoke (deletes the session at once) and Rename.
- QR rendering: a small inline QR encoder in `src/lib/qr.ts` (byte mode, ECC M). **Check at exec time** whether that is simpler than adding the `qrcode` dependency; adding it is allowed.
- [ ] Tests:
  - A code is single use.
  - An expired code is rejected.
  - A revoked device's cookie → 401.
  - Pairing attempts are rate limited.
- Commit.

### Task 7.2: Device inbox (clipboard / screenshot / share sync)
**Files:** `src/db/schema.ts` (`inbox_items { id, kind enum["text","url","image","file"], content text, blob bytea null, fromDeviceId, createdAt, consumedAt }`), `src/lib/inbox.ts`, `src/app/api/inbox/route.ts`, `src/components/chat/InboxPanel.tsx`. **Test:** `tests/inbox.test.ts`.
- "Send clipboard" button uses `navigator.clipboard.readText` / `read()` for images. Share-target items (6.2) can go to the inbox.
- Other devices get a Web Push ("Clipboard from Phone"). Opening it copies the item or offers download.
- Items auto-expire after 24 h. Blobs are capped at 10 MB.
- Agent tool `read_inbox` lets you ask "what did I send from my phone?". This is the paired-computer search equivalent.
- [ ] Tests:
  - Expiry.
  - Size cap.
  - Push sent to every device except the sender.
  - `read_inbox` returns the newest items first.
- Commit.

## P8: Security, system, onboarding

### Task 8.1: Login lockout + secrets at rest
**Files:** `src/lib/auth.ts`, `src/lib/crypto.ts`, `src/db/schema.ts` (`auth_state`), the secret readers and writers. **Tests:** `tests/auth.test.ts`, `tests/crypto.test.ts`.
- Lockout: after 5 failures, lock for 60 s. Each further lock doubles, up to 1 h. Stored in the DB so it survives restarts. Returns 429 with `retryAfter`.
- `encryptSecret` / `decryptSecret`: AES-256-GCM.
  - Key = SHA-256(`JARVIS_SECRET_KEY`, falling back to the passphrase).
  - Format `v1:<iv>:<tag>:<ct>`.
  - Legacy plaintext is read through and re-encrypted on the next save.
  - Covers provider keys, STT and search keys, Gmail tokens, MCP headers/OAuth, Telegram secrets kept in the DB.
- [ ] Tests:
  - Round-trip.
  - Tampering throws.
  - Legacy plaintext is accepted.
  - The 6th failure → 429.
- Commit.

### Task 8.2: App lock + passkey unlock
**Files:** `src/lib/webauthn.ts`, `src/app/api/auth/webauthn/*`, `src/components/chat/LockScreen.tsx`, settings (`idleLockMinutes` default 0 = off). **Test:** `tests/webauthn.test.ts`.
- Idle lock overlays the app and requires the passphrase or a passkey (WebAuthn, platform authenticator: fingerprint or Windows Hello). This is OGAM's planned biometric unlock.
- WebAuthn is implemented with the WebCrypto verify API: ES256 and RS256, and only the `none` attestation is accepted.
- **Check at exec time:** if hand-verifying is error-prone, add `@simplewebauthn/server` + `@simplewebauthn/browser`. That dependency is allowed.
- [ ] Tests:
  - Challenge single use.
  - Wrong origin rejected.
  - The counter only increases.
- Commit.

### Task 8.3: Diagnostics
**Files:** `src/lib/logbuf.ts`, `src/app/api/diagnostics/route.ts`, Settings → System → Diagnostics (both UIs). **Test:** `tests/diagnostics.test.ts`.
- Contents: version + git sha, Node, OS, RAM, DB kind and size, health of the active provider, last cron tick, a 500-line scrubbed log ring buffer, and client device info. "Download problem report" saves a JSON file.
- [ ] Tests: the scrubber removes `sk-…`, `Bearer …` and the passphrase; the report has no keys. Commit.

### Task 8.4: Storage breakdown + cleanup
**Files:** `src/lib/storage-stats.ts`, `src/app/api/storage/route.ts`, Settings → System → Storage. **Test:** `tests/storage-stats.test.ts`.
- Shows bytes per table.
- Orphans: chunks without a document, and media that no message, film or gallery pin references and that is older than 30 days. Cleaning up asks for confirmation.
- [ ] Tests: orphans are detected and referenced media is never deleted. Commit.

### Task 8.5: Onboarding + Guide
**Files:** `src/components/chat/SetupWizard.tsx`, `src/components/chat/Checklist.tsx`, `src/app/api/setup/route.ts`, `src/components/chat/Guide.tsx`. **Test:** `tests/setup.test.ts`.
- Wizard (shown only when no usable provider exists):
  1. Add a provider profile: paste a key, pick a preset, "Test" runs a health check.
  2. "What you use": choose voice, email/calendar, research, images, writing. This enables the related features and tools.
  3. Test voice.
- Checklist with a progress bar: provider ✓, voice ✓, Google connected, first memory, first project, push enabled, device paired.
- Guide: feature tiles, plus an "Ask" box that answers from a system prompt built from `USER_GUIDE.md`.
- [ ] Tests:
  - The wizard shows only when no provider is usable.
  - Picks toggle the right settings.
  - Checklist state is derived from the DB.
- Commit.

## P9: Appearance & language

### Task 9.1: Light theme
**Files:** `src/app/globals.css` (tokens under `[data-theme="light"]`), the theme toggle, the `public/os` WebGL lattice colours. **Test:** `tests/theme.test.ts`.
- Theme options: system, dark, light. Dark stays the default (PRODUCT.md). Light must meet WCAG AA contrast on the token pairs.
- [ ] Test: the contrast checker passes on every token pair. Commit.

### Task 9.2: UI i18n
**Files:** `src/lib/i18n/{index.ts,en.json,bn.json,…}`, string extraction across components. **Test:** `tests/i18n.test.ts`.
- A tiny `t(key, vars?)` with an English fallback. No dependency.
- The language setting also sets the TTS/STT language default and the reply-language instruction in the system prompt.
- Start with en, bn, hi, es, fr, de, ar (RTL via `dir`, with logical CSS properties).
- [ ] Tests:
  - A missing key falls back to en.
  - Every locale has the en key set (CI check).
  - RTL sets `dir`.
- Commit.

---

## Phase order & sizing

| Phase | Tasks | Size | Depends on |
|---|---|---|---|
| P1 Providers & reliability | 1.1–1.2 | M | — |
| P2 Chat engine | 2.1–2.7 | L | 1.1 |
| P3 Projects & personas | 3.1–3.3 | M | 1.1 |
| P4 Tools | 4.1–4.5 | L | 4.4 write tools need 4.5 |
| P5 Media & input | 5.1–5.5 | L | 5.2 needs 4.5 |
| P6 Writing tools | 6.1–6.2 | S | — |
| P7 Cross-device | 7.1–7.2 | M | 7.2 uses 6.2 share route |
| P8 Security/system/onboarding | 8.1–8.5 | M | 8.5 needs 1.1 |
| P9 Appearance & language | 9.1–9.2 | M | last (touches every component) |

**Parallel waves:** after P1:
- Wave A: P2 ∥ P3 ∥ P6 ∥ P8.1–8.4.
- Wave B: P4 ∥ P5 ∥ P7.
- Then P8.5 and P9.

The shared hot files are `src/db/schema.ts` and `src/lib/chat-tools.ts`. Do all schema edits upfront per wave, and give `chat-tools.ts` a single owner per wave (the 2026-12-10 pattern).

## Open decisions

1. **Gmail send scope:** the app is draft-only by design today. Task 4.5 adds `gmail.send` behind approval, which needs Google re-consent. Confirm before 4.5.
2. **Dependencies:** `qrcode` (7.1) and `@simplewebauthn/*` (8.2) are allowed if hand-rolling is riskier. Check at exec time.
3. **Languages for 9.2:** the starter set above. Adjust as you like.
