# Flow: Accessibility sweep

**Screens:** `screens/` · `aria-snapshot-desktop.txt` (full interactive-tree capture)

## Findings
| # | Check | Result |
|---|-------|--------|
| AC1 | Interactive elements have accessible names (buttons/links/textboxes) | ✅ all named in snapshot |
| AC2 | Images missing alt | ✅ 0 |
| AC3 | Inputs labeled (label/aria-label/placeholder) | ✅ 0 unlabeled |
| AC4 | `<html lang>` present | ✅ `en` |
| AC5 | Keyboard focus visible (3× Tab) | ✅ focus ring on "left_panel_close" — `01-focus-ring-tab.png` |
| AC6 | Heading hierarchy | ⚠️ chat page has **no `h1`** (login/settings do) — QA-5 |
| AC7 | Error announcement | ⚠️ login error paragraph not exposed as alert — QA-3 |
| AC8 | Assistant markdown in a11y tree | ⚠️ sometimes absent from snapshot — QA-5 (verify with real SR) |

## Recommendations
`role="alert"` on auth error; `h1` on chat; run NVDA/VoiceOver pass for QA-5.
