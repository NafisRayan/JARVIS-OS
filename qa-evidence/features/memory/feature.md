# Feature: Long-term memory

**Screens:** `screens/`

## Covered behaviors
- **remember:** "Remember that I prefer tea over coffee." → stored ("Noted…"). `01-remember-recall.png`
- **Same-conversation recall:** answered from context immediately.
- **Cross-session recall:** New chat → "Do you know my drink preference?" → "Your records indicate a preference for tea over coffee" — via recent-memories prompt injection (top 20). `02-cross-session-recall.png`
- **Storage:** `memories` rows carry optional embeddings (semantic path unit-tested; keyword fallback unit-tested).

## Edge cases
- Blank memory rejected (unit-tested).
- Search is case-insensitive substring when no embeddings model; cosine ranking when configured.

## Issues / Recommendations
- No user-facing memory management (view/forget). Recommend a Settings screen before real use — memories silently influence every reply.
- With no embeddings model configured, recall is keyword-only — set an embeddings model for semantic matching.
