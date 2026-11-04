# Flow: Navigation

**Screens:** `screens/`

| # | Case | Expected | Actual | Evidence |
|---|------|----------|--------|----------|
| N1 | Sidebar collapse/expand | Panel toggles, transcript reflows | ✅ | `01-sidebar-collapsed.png` |
| N2 | Model picker | Dropdown opens with provider models, Escape closes | ✅ | `02-model-picker-open.png` |
| N3 | Recent conversations | Click loads that conversation into transcript | ✅ (loaded run_code conversation) | `03-recent-conversation-loaded.png` |
| N4 | New chat | Clears transcript; empty-state chips appear | ✅ | features/chat/screens/04, 06 |
| N5 | Settings ↔ chat round-trip | "← Back to chat" returns with state | ✅ (auth flow A5, settings screens) | flows/auth/screens/06 |

No dead links or stuck states observed across repeated navigation.
