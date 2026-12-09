# DESIGN.md — JARVIS

*(Extracted from src/app/globals.css — source of truth.)*

## Two themes, one app
1. **"Neon noir"** (login, `/basic`): near-black canvas `#070709`, surface `#16161c`, brand gradient pink→magenta→violet (`#ff8ae0 → #ec4899 → #a855f7`), accent `#ec4899`, glow shadows, glass utilities.
2. **"/os"** (default UI): near-black `#030303`, panels `#121212`, fields `#0c0c0c`, hairlines `rgb(255 255 255 / 0.14)`, pill chrome `rgb(255 255 255 / 0.16)` on translucent bars `rgb(46 46 46 / 0.72)`, greys `#6f6f6f/#9a9a9a/#d9d9d9`, ink `#0d0d0d` for on-light accents.

## Typography
- `/basic`: Jakarta (via next/font), system fallback.
- `/os`: system sans stack (`-apple-system, Helvetica Neue, …`) + IBM Plex Mono for data/tags.
- Small type scale, generous letter-spacing on labels/caps.

## Radii
Uniform pill-heavy scale: 8/12/16/20/24/28px; chrome bars and nav are fully pill-shaped.

## Motion
- Single duration: 250ms, `ease` (basic) / `--ease-os: cubic-bezier(0.22, 0.9, 0.28, 1)` (os).
- Signature micro-motion: equalizer bars (`os-eq` 0.9s) while speaking; pulse for recording; fade-in 350ms for views.
- Sliding indicator on pill nav (useSlidingIndicator) — springs not used, transform transitions only.

## Components
- Pill nav (PillNav) with sliding highlight; clocks + sound toggle in top chrome.
- Sections/cards on hairline borders, translucent fields, thin scrollbars (`os-scrollbar`).
- Status colors: success `#34d399`, danger `#f87171`, warning `#fbbf24`.
- Icons: lucide-react, small (14–18px), monochrome, muted → foreground on hover.

## Constraints
- Dark-only today (no light theme, no color-scheme switching).
- Touch targets must survive Android (Capacitor); safe-area insets expected.
