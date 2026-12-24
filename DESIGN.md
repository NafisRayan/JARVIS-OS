# DESIGN.md — JARVIS

A near-black canvas, poster-sized white headlines, charcoal cards that show hierarchy by lift, and one or two
glowing gradient cards. Based on Framer's marketing system, adapted to an app. Dark only.

**Exception:** the Tools page (`#/tools`) keeps its own look, and so does the nav on every view. Their tokens, type and
Button/Input/Badge variants start with `tools` (ESLint reserves them), `tools-type` shields them from the body
voice, and `scripts/tools-parity.mjs` must report 0 differences after any design change.

Source of truth: `src/app/globals.css` (tokens), `src/components/ui` (primitives), `src/components/shared/kit.tsx`
(compositions). The brief named its tokens without values; the hex values below are Framer's published ones.

## Colour

| Token | Value | Use |
|---|---|---|
| `background` (canvas) | `#090909` | Every page |
| `card`, `popover` (surface-1) | `#141414` | Cards, dialogs, menus, composer, user bubble |
| `secondary`, `accent` (surface-2) | `#1c1c1c` | Selected tab, hover, controls on cards |
| `control` | one step above its parent | Charcoal pills and fields; resolves by surface |
| `border` / `hairline-soft` | `#262626` / `#1a1a1a` | Fields and lists / pane and row dividers |
| `foreground` / `muted-foreground` | `#ffffff` / `#999999` | Text is one or the other, nothing between |
| `primary` | `#ffffff` on `#000000` | The one primary pill |
| `link`, `ring` | `#0099ff` | Links, focus, text selection. Never a fill |
| `destructive` / `warning` / `success` | `#ff5577` / `#ff7a3d` / `#22c55e` | Text and glyphs only |

Spotlight gradients: violet `#6a4cf5`, magenta `#d44df0`, orange `#ff7a3d`, coral `#ff5577`. Each glows from the top
right into a deep shade so white text stays readable.

## Type

Display is **Mona Sans** at 500 (the open substitute for GT Walsheim Medium). Body is **Inter Variable**, self-hosted
with `cv01 cv05 cv09 cv11 ss03 ss07 dlig` on (Google's build drops them). Code is IBM Plex Mono.

| Class | Size / line / tracking | Use |
|---|---|---|
| `text-5xl` | 110 / 0.85 / -5% | Largest hero |
| `text-4xl` | 85 / 0.95 / -5% | Page headline (`PageTitle`) |
| `text-3xl` | 62 / 1.0 / -5% | Login, lock, pair and error headlines |
| `text-2xl` | 32 / 1.13 / -3.1% | Dialog and spotlight titles, big figures |
| `text-xl` | 22 bold / 1.2 / -3.6% | Card titles |
| `text-subhead` | 24 / 1.3 | Lead line inside a spotlight card |
| `text-lg` | 18 / 1.3 | Lead paragraphs |
| `text-sm` | 15 / 1.3 | Default body |
| `text-row`, `text-button` | 14 / 1.4 and 1.0 | Rows and labels, buttons |
| `text-xs`, `text-micro` | 13, 12 / 1.2 | Captions, footnotes |

Headlines clamp down on small screens and keep their percentage tracking. Arabic, Urdu, Hindi and Bangla get none:
tight tracking breaks joined scripts.

## Shape, space, depth

- Radius: 4 chip, 6 badge, 10 field, 15 menu and image, 20 card and dialog, 30 spotlight, full for pills and circles.
- Space: 5 / 10 / 15 / 20 / 30 / 40. Content is at most 1199px wide; card columns go from 2 to 1 below 810px.
- Depth: lift first. `shadow-float` (light top edge + drop) for things that float; `shadow-focus` for focused fields.

## Components

- **Button**: `default` white pill (one per view, card or dialog), `secondary` charcoal pill, `translucent` on gradients,
  `destructive` charcoal with coral text, `ghost`, `link`. Presses shrink. 44px tall; small sizes extend their touch area.
- **IconButton**: 40px charcoal circle (44px on touch); small sizes are bare.
- **Tabs**: canvas track, selected item lifts to surface-2. No colour.
- **Nav**: the Tools page's pill on every view (white selected item, Tools type). See-through `tools-pill` track on Tools,
  the same grey as solid `tools-pill-solid` elsewhere so content scrolling under it stays hidden.
- **SpotlightCard**: one or two per page, always a card, never a section background. Today: Getting started (violet),
  empty gallery (coral), Code intro (magenta), empty browser (orange).

## Rules

- Raw `<button>`, `<input>` and friends fail lint: use `ui` or `shared`.
- `className` on a primitive is for layout. No colour literals in views.
- No bordered ghost buttons, no square buttons, no light theme, no second accent.
- Settings that change what an agent may do never change on an arrow or letter key alone.
- Works at 390px with no sideways page scroll.
