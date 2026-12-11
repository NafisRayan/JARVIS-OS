# Flow: Navigation & Routing

**Prerequisites:** authenticated session.
**Scope:** `/` redirect, OS hash views, pill nav, grid/list tool views, sidebar sessions, cross-UI links.

## Steps & results
1. `GET /` (authenticated) → redirects to `/os` ✓.
2. OS pill nav **Tools / Chat / Settings** + header **DATA** link drive hash routes
   `#/tools`, `#/chat`, `#/settings`, `#/data` — all verified with screenshots:
   - Tools grid (WebGL cover-flow, 20 tools): `../../features/settings/screens/02-os-settings-model-section.png` era state → `screens/` below.
   - List view ("All tools · 20 tools", searchable, grouped RESEARCH/GENERATE/…): `screens/01-os-tools-list-view.png`.
   - Chat view: `screens/02-os-chat-view.png`.
3. Direct hash navigation (`open /os#/settings`, `/os#/data`, `/os#/chat`) renders the right view ✓.
4. Unknown hash `#/bogus` → **graceful fallback to Tools view**, no crash, no error text (documented as acceptable; see `../error-paths/flow.md`).
5. OS ↔ Basic cross-links: Settings header **BASIC UI ↗** link, `/basic` sidebar **OS UI ↗** — both navigate correctly.
6. Recent sessions (OS sidebar) restore and open the right transcript; `/basic` History rows open sessions too (shared backend ✓).
7. Model picker opens from the chat header, live `/models` list, search filter works, current model marked selected, Escape closes — `../../features/chat/screens/07..09-os-model-picker*.png`.

## Issues
- **QA-14 (a11y, moderate):** all four OS views are mounted at once; each has its own `h1` (4 total per page) and inactive views' headings remain in the accessibility tree via `opacity: 0`. See `../accessibility/flow.md`.
- Cosmetic: the WebGL tools carousel shows a duplicated "NEWS HEADLINES" tile at the wrap-around edge — intentional carousel wrap, not a data bug.

## Recommendations
- Toggle inactive views with `display:none` (or `inert`/`aria-hidden`) so only one `h1` is exposed at a time.
