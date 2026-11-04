# Feature: Tools (todos, weather, news, notes/events, gmail)

**Screens:** `screens/`

## Covered behaviors (live model + real DB)
- **add_todo:** "Add a todo: buy milk" → tool executed → "Done, sir. Added to your to-do list." `06-tool-add-todo.png` (in chat/screens)
- **list_todos:** "What is on my todo list?" → "You have one item: buy milk (ID: 1)" — real DB round trip. `07-tool-list-todos.png` (in chat/screens)
- **get_weather:** "What's the weather in Tokyo right now?" → live Open-Meteo answer (overrides saved location). `01-weather.png`
- **get_news:** greeting + research flows pulled live headlines.
- Gmail tools: connectivity-gated; "not configured" state renders gracefully in Settings (features/settings evidence). Full Gmail flows need user OAuth credentials — unit tests cover scopes/URL/token states.

## Edge cases
- Weather without saved location or city → clear error to the model ("No location set…") — unit-tested (`tests/weather.test.ts`).
- Tool loop capped at 6 steps (chat) / 12 (research) — stepCountIs enforced in `jarvis-agent.ts`.

## Issues
- QA-7: tool executions are invisible in the transcript (no status chips), so users can't tell which tool ran.

## Recommendation
Add streamed tool-status UI; consider surfacing tool errors verbatim to the user (current behavior already relays tool failure text — verified by unit prompt tests).
