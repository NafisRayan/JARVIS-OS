# Flow: Responsive layout (390×844, iPhone-class)

**Screens:** `screens/`

| # | Case | Result | Evidence |
|---|------|--------|----------|
| R1 | Chat page at 390px | ✅ Sidebar becomes hamburger + history drawer; single-column transcript; composer adapts; mode picker wraps inline | `01-mobile-chat.png` |
| R2 | Message actions | ✅ Icon row wraps under message, all tappable-size | `01-mobile-chat.png` |
| R3 | Settings at 390px | ✅ Sections stack; inputs full-width | features/settings screenshots (same session) |

## Issues
- **QA-6 (Minor):** the chat error toast overlaps the footer disclaimer text ("JARVIS can make mistakes…") at the bottom of the viewport — z-index/stacking collision. Evidence: `01-mobile-chat.png` bottom edge.
