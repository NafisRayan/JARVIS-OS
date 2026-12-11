# Flow: Accessibility

**Prerequisites:** authenticated session; both UIs.
**Scope:** landmarks, headings, labels, alt text, language, focus visibility, keyboard operation, ARIA tree integrity.

## Automated checks (eval + ARIA snapshots)
| Check | /os | /basic |
|---|---|---|
| `lang` attribute | `en` ✓ | `en` ✓ |
| `<main>` landmark | 1 ✓ | 1 ✓ |
| `<nav>` landmarks | 3 ✓ | ✓ |
| Images without `alt` | 0 ✓ | 0 ✓ |
| Buttons w/o accessible name | 0 ✓ | 0 ✓ |
| `h1` count | **4 (2 visible, 2 opacity:0)** ✗ QA-14 | 1 ✓ |
| Unlabeled file input | 1 ✗ | 1 ✗ |

ARIA evidence: `screens/aria-snapshot-os-chat.txt`, `screens/aria-snapshot-basic-chat.txt` (full
accessibility trees dumped from the live pages).

## Keyboard
- Tab traversal from the chat surface reaches composer controls in sensible order; after 5 Tabs focus
  lands on the MIC button with a **visible 2px solid outline** ✓ (focus rings present).
- Login form: field → Enter submits; disabled button blocks empty submit.
- Chat send is disabled when empty (prevents empty submits by keyboard too).

## Findings
- **QA-14 (moderate, a11y):** the OS route mounts all views simultaneously and toggles them with
  `opacity`. Result: four `h1`s per page; the inactive "Data" and "Settings" headings occupy layout space
  (t=47, h=68) and remain in the accessibility tree (`opacity:0` keeps content exposed to most screen
  readers). "Chat with JARVIS" h1 is a 1px sr-only pattern (acceptable alone, but combined with the others
  the heading hierarchy is broken). Evidence: eval probes + `aria-snapshot-os-chat.txt`.
- **Unlabeled file input** in both settings UIs (upload control announces nothing). Recommend
  `aria-label="Upload documents"` (and "Add photos" for the composer attach input).
- Positive: prior-audit QA-3 (login alert role) and QA-5 partial (chat h1 exists as sr-only) verified.

## Recommendations
1. Render only the active OS view (or apply `display:none`/`inert` to inactive ones); single `h1` per route.
2. Label all file inputs.
3. Manual screen-reader pass (NVDA/VoiceOver) recommended for the chat transcript streaming region and quiz widget.
