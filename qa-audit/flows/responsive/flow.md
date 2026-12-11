# Flow: Responsive Layouts (390×844 mobile · 1440×900 desktop)

**Prerequisites:** authenticated session.
**Scope:** both UIs at phone width; sidebar/drawer behavior; composer ergonomics; settings/data layouts.

## Steps & results (all at 390×844 unless noted)
1. `/os#/tools` — WebGL grid adapts (smaller tiles, top chrome condenses, tagline hidden). `screens/01-mobile-os-tools.png`.
2. `/os#/chat` — transcript + tool chips + message actions fit; sidebar collapses to a **"Show chat history"** button; mode pills compress ("DEEP RESEARCH" → "RESEARCH"). `screens/02-mobile-os-chat.png`.
3. `/os#/settings` — sections render; MY DATA / BASIC UI / LOG OUT actions available. `screens/03-mobile-os-settings.png`.
4. `/os#/data` — CRUD forms usable at phone width. `screens/04-mobile-os-data.png`.
5. `/basic` — header shows hamburger **Menu**; transcript, cards and composer fit. `screens/05-mobile-basic-chat.png`.
6. `/basic` Menu tap → **drawer slides in with overlay** (New chat, Recent, nav links, Logout). `screens/06-mobile-basic-menu-open.png`.
7. Desktop 1440×900 verified throughout the whole audit (all other evidence).

## Issues
- None blocking at 390px. (Prior-audit QA-6 toast overlap is obsolete: errors now render inline in the transcript.)

## Recommendations
- The OS pill nav sits close beneath the mobile composer — worth a visual pass for thumb-reach, no functional overlap found.
