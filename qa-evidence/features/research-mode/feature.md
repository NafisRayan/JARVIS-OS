# Feature: Deep Research mode

**Screens:** `screens/`

## Covered behaviors
- Mode picker: Chat / Deep Research segmented control above composer (both composer surfaces). Evidence in chat/screens (`mode picker` visible in 02-reply-rendered.png) and research/screens.
- Research query → agent required multi-hop tool use (get_news/web_search/read_web_page), produced:
  - numbered markdown synthesis
  - BBC source links inline (clicked refs present in a11y snapshot)
  - confidence statement — `01-research-reply.png`
- 12-step loop budget (vs 6 in chat) — unit-tested agent construction (`tests/jarvis-agent.test.ts`).

## Edge cases
- Unknown `mode` values fall back to "chat" (route validation, unit-covered at contract level).
- Fabrication guard in prompt ("Never fabricate sources") — verified wording present in prompt unit tests.

## Recommendation
Research runs can exceed 60s on slower models — consider a progress indicator ("researching…" state) during long loops.
