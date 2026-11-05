# JARVIS "Neon Noir" Rebrand — Design

Date: 2026-11-05 · Status: approved (user, this conversation)

## Goal

Restyle the JARVIS assistant from the Gemini-style theme to the reference mobile mock's
visual language: near-black canvas, pink→magenta→violet gradient signature, glass and
glow accents, pill CTAs, 24px cards, geometric rounded type. Full parity scope:
restyle all existing screens, add the mock's home landing (as chat empty state), and
restyle the existing voice session around a gradient orb. No functional changes.

## Signature

One bold element: the brand gradient `linear-gradient(135deg, #ff8ae0, #ec4899 45%, #a855f7)`.
It appears in exactly four places — user bubbles, primary buttons (send/mic/CTAs),
home hero aurora, voice orb. Everything else stays quiet near-black.

## Tokens (`src/app/globals.css`)

| Token | Old | New |
|---|---|---|
| background | #0f0f0f | #070709 |
| surface / hover | #1e1f20 / #282a2c | #16161c / #1f1f27 |
| bubble | #333537 (user pill) | removed — user bubble uses gradient |
| foreground / muted | #e3e3e3 / #c4c7c5 | #f4f4f6 / #9a9aa5 |
| border | #282a2c | #23232b |
| accent / hover | #0b57d0 / #1b6ef3 | #ec4899 / #f472b6 |
| accent-soft / on-accent-soft | #c2e7ff / #001d35 | #ffd7ee / #4a0e2e |
| link | #a8c7fa | #f0abfc |
| success/danger/warning | grays | #34d399 / #f87171 / #fbbf24 |
| grad-brand | — | gradient above |
| glow | — | `0 10px 40px -12px rgba(236,72,153,.5)` |

Radii: sm 8 · md 12 · lg 16 · xl 20 · 2xl 24 · 3xl 28. Motion: 250ms ease.
Font: Plus Jakarta Sans 400–800 (replaces unlicensed Google Sans). Type utilities
gained weight/tracking for the mock's heavier headings.

New utilities: `.grad-brand`, `.glass` (white-4% + blur), `.hero-aurora` (two radial
blobs), `.orb`/`.orb-halo`/`.orb-idle`/`.orb-live` + `orb-breathe`/`orb-pulse` keyframes,
reduced-motion guarded. Removed: `eq` keyframes + `.eq-bar` (replaced by orb).

## Surfaces

1. **Home landing = chat empty state** (no new route): aurora hero ("{greeting}, sir" +
   "Create, explore, be inspired"), composer pill, tool-card row mapping to real
   capabilities (Image studio → pre-fills "Generate an image of "; Deep Research →
   switches mode; News → existing template prompt), History list from existing grouped
   sessions with gradient chips (hue-rotated per index) and chevrons; click loads session.
2. **Chat**: user bubble + interim → gradient pill, white text; assistant reply wrapped
   in elevated `bg-surface rounded-3xl border` card, actions row inside below a hairline;
   sources/quiz inside card; mode-picker active chip and followups keep token styling.
3. **Sidebar**: outlined "New chat" pill; rows unchanged otherwise (near-black inherits).
4. **Header**: logo/brand spark pink; J avatar → gradient; otherwise unchanged.
5. **Voice session**: EQ bars → layered orb (halo + gradient sphere; breathing when
   idle, pulsing when listening/speaking); controls: TTS-mute toggle (surface circle) ·
   big gradient mic = mic-pause toggle · ✕ end. Picker/Confirm buttons → gradient.
6. **Data / Settings / Login**: inherit tokens; primary CTAs → gradient buttons
   (`grad-brand text-white hover:opacity-90`); cards inherit 24px radius.

## Explicitly out

"Try premium" (no billing), avatar photos, "Text writer" persona labels, any logic/
API/schema changes. All icon glyphs stay Material Symbols Rounded.

## Verification

Dev server + browser at 393×852: home, conversation, sidebar, data, settings, voice
session screens visually checked; existing test suite still green.
