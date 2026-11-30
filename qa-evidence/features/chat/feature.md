# Feature: Chat

**Screens:** `screens/` · **Related flows:** research-mode, code-execution, error-paths (settings)

## Covered behaviors
- **Happy path:** message → streaming reply → per-message actions (Copy, Read aloud, Good/Bad, Regenerate, Edit) → followups → auto-TTS. Real model (`glm-4.7-flash`). `01-streaming-in-flight.png`, `02-reply-rendered.png`, `03-multiturn-reply.png`
- **Multi-turn context:** second question answered in context ("connected to my real data" → correct capability summary). `03-multiturn-reply.png`
- **New chat:** transcript cleared; empty-state screen with suggestion chips (Latest news, My to-do List, My schedule, Check my email, Quiz me, Explore a topic). `04-new-chat-cleared.png`, `05-after-new-chat.png`, `06-empty-state-chips.png`
- **Sidebar history:** recent conversations listed by title, clickable. flows/navigation/screens/03-recent-conversation-loaded.png
- **Boundaries:** 15,000-char message accepted via API (200); empty composer → Send disabled (`01-streaming-in-flight.png` shows disabled state).
- **Model picker:** active model shown in header; dropdown opens. flows/navigation/screens/02-model-picker-open.png
- **Error path:** unreachable provider → inline error bubble "Failed after 3 attempts. Last error: AI_APICallError: Cannot connect to API: bad port". features/settings/screens/02-chat-provider-error.png

## Issues
- QA-5: no `h1`; assistant markdown sometimes absent from a11y tree.
- QA-7: no tool-status chips.
- QA-6: mobile error toast overlap.

## Recommendations
Stream tool-status parts; add `h1`; verify markdown a11y with a screen reader.
