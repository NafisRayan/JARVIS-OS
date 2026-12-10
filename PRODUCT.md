# PRODUCT.md — JARVIS

*(Derived from README.md, USER_GUIDE.md, AGENT_HANDOVER.md — repo docs of record. Refine anytime.)*

## Users
- Exactly one user: the owner, a technical power user. Desktop (Windows, Chrome) and Android (Capacitor APK).
- No onboarding for strangers, no multi-tenant concerns, no marketing surfaces. Every screen is a daily-driver tool.

## Product Purpose
- A personal AI assistant in the "JARVIS" idiom: chat-first, voice-first (British-accented TTS replies, STT input), agent tools (todos, notes, memories, reminders, schedules, Gmail, news/search, image/video generation, code execution), Telegram bridge, automations, incoming webhooks.
- Works with any OpenAI-compatible provider (OpenAI, OpenRouter, Ollama). Everything is configurable in Settings; single-user auth via passphrase.

## Surfaces
- `/os` (default): full-screen "OS" interface — WebGL tools grid, chat, "My data" management, Settings; hash-routed views (#/tools #/chat #/data #/settings), pill chrome, clocks.
- `/basic`: classic chat UI with sidebar (recent chats, logout) and its own settings/data pages.

## Tone & Personality
- Competent butler: addresses the user as "sir", terse answers, quiet confidence. Voice replies are the signature moment.
- The fantasy is Tony Stark's HUD, but the job is productivity: information density is welcome, decoration is not.

## Anti-references
- Generic SaaS dashboard: rows of identical stat cards, purple-gradient hero sections, emoji confetti.
- Cluttered settings walls: unreduced 40-field forms with no grouping.
- Consumer chatbot cuteness: heavy illustrations, rounded bubbly everything.

## Strategic Principles
- Speed and latency feel matter more than visual richness; the user lives in the composer.
- Voice is first-class: every reply is spoken; the mic is a primary input, not a gimmick.
- Progressive disclosure: advanced config (API keys, models, feeds, webhooks) must stay out of the daily chat path.
- Dense-but-calm: dark canvas, hairline borders, small type scales; status shown through subtle motion (equalizer, pulse), not banners.
