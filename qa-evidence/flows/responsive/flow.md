# Flow: Responsive layout (390×844, iPhone-class)

**Screens:** `screens/`

| # | Case | Result | Evidence |
|---|------|--------|----------|
| R1 | Chat page at 390px | ✅ Sidebar becomes hamburger + history drawer; single-column transcript; composer adapts; mode picker wraps inline | `01-mobile-chat.png` |
| R2 | Message actions | ✅ Icon row wraps under message, all tappable-size | `01-mobile-chat.png` |
| R3 | Settings at 390px | ✅ Sections stack; inputs full-width | features/settings screenshots (same session) |

## Issues
- **QA-6 (Minor) — CLOSED 2026-11-30, obsolete:** the chat redesign removed the footer disclaimer ("JARVIS can make mistakes…") and errors now render inline in the transcript above the composer, not as a floating toast. Re-verified at 390×844: `02-mobile-chat-rebrand.png` (no overlap possible).
