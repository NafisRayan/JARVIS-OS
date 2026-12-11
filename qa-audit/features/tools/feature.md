# Feature: Agent Tools

**Prerequisites:** provider with `toolCapable=true`; live integrations (RSS/Open-Meteo/DB).
**Scope:** the agent loop invoking real tools from natural language in `/os`.

## Verified tool runs (live model)
| Prompt | Tool chip | Outcome | Evidence |
|---|---|---|---|
| "Add a todo: QA audit milk run" | `TODO` | Row created (API-verified, id 21) + confirmation reply | `screens/01…02-os-tool-*.png` |
| "What is on my todo list right now?" | `TODOS` | Read both open todos correctly | `screens/03-os-tool-list-todos.png` |
| "What's the weather in Tokyo right now?" | `WEATHER` | Live Open-Meteo: 9.7 °C, rain 100 % | `screens/04…05-os-weather-*.png` |
| "Search my documents: secret code word" | `DOCS` | Retrieved `BUMBLEBEE-42` from indexed file | `../documents/screens/04-rag-retrieval-via-chat.png` |

- Weather worked with `location` setting **empty** when an explicit city is given (location is only the
  default for "here" questions) — documented positive finding.
- Tool-status chips render above the assistant message (prior-audit QA-7 **fixed**).

## Not live-exercised this run (environment-limited)
- Web search / Read-any-page standalone prompts (exercised inside Deep Research: 4×SEARCH + 6×READ — see
  `../research-mode/`), news via chat (headlines verified via greeting + digest), Gmail/Google tools
  (OAuth env missing — tools correctly report "not configured"), image gen is its own feature doc,
  run_code (toggle off; unit-tested), Telegram (env missing).

## Issues
None. Tool loop latencies: simple tools 8–25s (free model), research ~90–120s (within the 60s×steps budget; UI shows in-flight stop button).

## Recommendations
- Add a stable e2e that asserts the DB row exists after an add-todo chat prompt (catches QA-09-class regressions).
