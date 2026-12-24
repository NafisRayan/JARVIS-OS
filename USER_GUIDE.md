# JARVIS — User Flow Guide

A complete end-to-end walkthrough of the app as a user experiences it: from first run to every feature.
Screenshots referenced below were captured during the full QA audit and live in the local `qa-evidence/` folder
(not committed — it stays on this machine).

---

## 1. Install & run

```bash
npm install
npm run dev
```

Open the printed URL (port 3000 if free, otherwise 3001/3002). Zero database setup: data is stored in an
embedded Postgres inside the project (production uses Neon).

---

## 2. First visit — login

You are redirected to the login screen. The passphrase defaults to `jarvis` (change via `JARVIS_PASSPHRASE` in `.env.local`).

![Logged-out redirect](qa-evidence/flows/auth/screens/01-logged-out-redirect.png)
![Login screen](qa-evidence/flows/auth/screens/02-login-empty-enter-disabled.png)

- **Wrong passphrase** → inline error "✕ Wrong passphrase, sir." (the submit button stays disabled until you type):

![Wrong passphrase error](qa-evidence/flows/auth/screens/04-login-wrong-error.png)

- **Correct passphrase** → you land in the chat:

![Login success](qa-evidence/flows/auth/screens/05-login-success-chat.png)

Log out anytime from the sidebar → **Logout**.

---

## 3. First load — the greeting

With an empty history, JARVIS greets you with the time of day and **live news headlines** (RSS, configurable in Settings), and reads it aloud automatically.

![Greeting with headlines](qa-evidence/features/greeting/screens/01-greeting-first-load.png)

---

## 4. Configure an AI provider (Settings)

Settings → enter your provider **base URL** + **API key** → **Fetch /models** → pick a model → Save.

![Provider unreachable error](qa-evidence/features/settings/screens/01-fetch-models-unreachable.png)

Also in Settings: **vision capable**, **tool support**, **allow code execution**, **location** (for weather), **embeddings model** (for semantic search), **image generation mode** (programmatic art / provider model), **RSS feeds**, **TTS voice**, **STT key** — all values persist.

![Settings saved values persist](qa-evidence/features/settings/screens/03-location-persists-fixed.png)

Everything else works without any keys.

---

## 5. Chatting

Type in the composer and press Enter. Replies stream in with per-message actions:
**Copy · Read aloud · Regenerate · Share · Save as note · Delete** (and **Edit** on your own messages) — and each reply is spoken aloud automatically.

![Reply rendered](qa-evidence/features/chat/screens/02-reply-rendered.png)

- **Multi-turn context** works — JARVIS remembers the conversation:

![Multi-turn reply](qa-evidence/features/chat/screens/03-multiturn-reply.png)

- **New session** starts a fresh chat (the old one stays in the sidebar) and an empty chat shows the suggestion chips (Latest news · My to-do list · My schedule · Check my email · Quiz me · Explore a topic):

![Empty state with chips](qa-evidence/features/chat/screens/06-empty-state-chips.png)

- **Model picker** lives in the header; **recent conversations** are in the sidebar:

![Model picker](qa-evidence/flows/navigation/screens/02-model-picker-open.png)
![Recent conversations](qa-evidence/flows/navigation/screens/03-recent-conversation-loaded.png)

- If the provider is unreachable, you get a clear inline error instead of silence:

![Provider error](qa-evidence/features/settings/screens/02-chat-provider-error.png)

---

## 6. Tools — JARVIS acts on your real data

Ask in plain language; the agent calls tools and acts:

- *"Add a todo: buy milk"* → saved to your list:

![Add todo via chat](qa-evidence/features/chat/screens/06-tool-add-todo.png)

- *"What is on my todo list?"* → reads your actual list:

![List todos](qa-evidence/features/chat/screens/07-tool-list-todos.png)

- *"What's the weather in Tokyo?"* → live Open-Meteo data:

![Weather](qa-evidence/features/tools/screens/01-weather.png)

While a tool runs, a status chip shows what's happening ("Adding to-do…", "Checking weather…", etc.).

---

## 7. Deep Research mode

Toggle **Deep Research** above the composer, then ask a research question. JARVIS breaks the question down,
searches and reads multiple pages, cross-checks, and answers with **numbered findings + linked citations + a confidence statement**.

![Research reply with citations](qa-evidence/features/research-mode/screens/01-research-reply.png)

---

## 8. Memory — JARVIS remembers you

- *"Remember that I prefer tea over coffee."* → stored as a long-term memory:

![Remember](qa-evidence/features/memory/screens/01-remember-recall.png)

- In a **brand-new chat**, JARVIS still knows it:

![Cross-session recall](qa-evidence/features/memory/screens/02-cross-session-recall.png)

---

## 9. Code execution

With **Allow code execution** enabled in Settings, ask for a calculation:

![run_code result](qa-evidence/features/code-execution/screens/01-run-code.png)

---

## 10. Documents — ask your own files

Settings → **Documents** → upload `.txt/.md/.json` files. They are chunked, embedded (semantic search) or keyword-indexed, and the agent can answer from them via the `search_documents` tool.

![Document uploaded](qa-evidence/features/documents/screens/07-upload-fixed-absolute-path.png)

---

## 11. Skills

Install playbooks from any public GitHub repo (Settings → **Skills** → paste `owner/repo` → Install), toggle them on/off, or remove them:

![Skills section](qa-evidence/features/skills/screens/01-skills-section.png)
![Install result](qa-evidence/features/skills/screens/05-install-reinstall-ok.png)

---

## 12. Scheduled agents — your morning briefing

Settings → **Scheduled agents**. Create one (name + digest/monitor + cron in UTC), then **Run now**:

![New agent form](qa-evidence/features/scheduled-agents/screens/01-new-agent-form.png)
![Agent created](qa-evidence/features/scheduled-agents/screens/02-created.png)

The agent gathers your news/todos/events/notes/email, composes a spoken-style report, posts it into chat history,
**generates an MP3 audio briefing** (▶ Audio button), and sends a **push notification**:

![Run completed](qa-evidence/features/scheduled-agents/screens/05-run-completed.png)
![Audio available](qa-evidence/features/scheduled-agents/screens/06-task-with-audio-button.png)

Listen to a real generated briefing: [briefing.mp3](qa-evidence/features/scheduled-agents/screens/briefing.mp3)

---

## 13. Reminders

Say *"Remind me at 5pm to check the oven"* in chat, or create one in **My data → Reminders**.
When due, JARVIS pushes a notification and posts the reminder into chat history.

![My data — Reminders panel](qa-evidence/features/data/screens/01-data-page.png)

> Timing precision depends on how often the scheduler runs (per-minute locally; Vercel's free cron is daily).

---

## 14. Automations — IF-THEN rules

My data → **Automations**: describe a trigger (WHEN) and an action (THEN) in plain language.
The agent evaluates the rule with its tools on a schedule (or **Run now**).

![Automations panel](qa-evidence/features/data/screens/01-data-page.png)

---

## 15. Image generation

*"Generate an image of a sunset over mountains"* — two selectable modes in Settings:

- **Programmatic** (default, free, no model): deterministic generative art drawn from your prompt.
- **Model**: your provider's image endpoint (set the image model in Settings).

The result is rendered directly in the chat and stored (gallery API: `/api/images`).

![Generated image served](qa-evidence/features/images/screens/01-programmatic-sunset.svg)

---

## 16. My data — manage everything

The **My data** page (`/#/data`) is your control panel:
**To-dos** (add/complete/delete) · **Notes** (add/delete) · **JARVIS's memory** (view/add/**Forget** — forgotten memories stop influencing replies immediately) · **Reminders** · **Events** · **Chat history search + export** · **Automations**.

![My data page](qa-evidence/features/data/screens/01-data-page.png)
![Todo completed + note added](qa-evidence/features/data/screens/03-note-listed.png)
![Memory forgotten](qa-evidence/features/data/screens/04-memory-forgotten.png)
![Memory re-added and recalled](qa-evidence/features/data/screens/06-recall-after-readd.png)

Search past conversations and export everything as Markdown or JSON:

![Chat history search + export](qa-evidence/features/data/screens/05-memory-readded.png)

---

## 17. Push notifications

Settings → **Notifications** → **Enable on this device** (production build + HTTPS; needs the service worker), then **Send test**:

![Push section](qa-evidence/features/push/screens/02-push-section.png)

---

## 18. Telegram — JARVIS in your pocket

Create a bot with @BotFather, set `TELEGRAM_BOT_TOKEN` + `TELEGRAM_WEBHOOK_SECRET`, run
`node scripts/telegram-set-webhook.mjs` — then chat with JARVIS from Telegram. State tracked via long-term memory.
Status shown in Settings. (Full setup guide in the README → *Telegram bridge*.)

---

## 19. Backup & restore

Settings → **Backup & restore** → **Download backup** (JSON of all your data; secrets excluded) or **Restore from file…**:

![Backup and restore](qa-evidence/features/settings/screens/03-location-persists-fixed.png)

---

## 20. Mobile & PWA

390px-wide phones get a hamburger sidebar, single-column transcript and adapted composer. The app is an
installable PWA with an offline shell.

![Mobile chat](qa-evidence/responsive/screens/01-mobile-chat.png)

---

## 21. Troubleshooting

| Symptom | Fix |
|---|---|
| Whole page 500s with "Aborted()" | Local database corrupted by a hard-killed dev server → `node scripts/reset-local-db.cjs --yes && npx drizzle-kit push --force` |
| Chat says "AI provider is not configured" | Settings → base URL/key/model |
| Tools "not configured" (Gmail) | Connect Google in Settings (needs Google Cloud credentials) |
| Reminder didn't fire on time | Scheduler frequency — run `/api/cron` per-minute locally (see README) |
| Wrong passphrase error invisible to screen readers | Known minor issue (QA-3) |

---

## Accessibility notes

All interactive controls are named and keyboard-reachable (focus ring shown on Tab):
![Focus ring](qa-evidence/accessibility/screens/01-focus-ring-tab.png)
