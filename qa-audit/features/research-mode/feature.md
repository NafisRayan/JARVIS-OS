# Feature: Deep Research Mode

**Prerequisites:** provider with tools; live web access.
**How:** toggle the DEEP RESEARCH radio above the composer (state verified: CHAT unchecked, DEEP RESEARCH
checked — `screens/01-os-mode-toggled.png`), ask a research question.

## Verified run
- Prompt: "What are the main alternatives to lithium-ion batteries? Brief comparison."
- In-flight: `screens/02…04-os-research-*.png` (stop button replaces send).
- Tool chips on the reply: **4× SEARCH + 6× READ** (multi-hop).
- Answer: structured comparison (sodium-ion / Li-S / solid-state / zinc-air) with **4 hyperlinked
  citations** and an explicit **confidence statement** ("some uncertainty remains…").
  `screens/05…07-os-research-*.png`.
- **Regenerate** on the research reply re-ran the turn and produced a table-formatted comparison
  (`../chat/screens/06-os-regenerate-done.png`).
- Runtime ~90–120s — inside the 12-step budget; UI stayed interactive.

## Issues
None. (Numeric bracket citations `[1]` absent but inline links present — cosmetic, matches "cited" claim.)

## Recommendations
- None for behavior; consider a progress indicator ("reading page 3 of 6") for perceived latency.
