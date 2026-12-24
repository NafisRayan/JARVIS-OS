# DESIGN.md — JARVIS

*(`src/app/globals.css` and `src/components/ui` are the source of truth.)*

## Look
Default shadcn/ui (new-york, neutral) on every screen, in dark (default) and light.
The Tools page (`#/tools`) and the floating nav are the signature exception: near-black canvas, white type,
hairlines, pill chrome, IBM Plex Mono labels. Their tokens and Button/Input/Badge variants start with `tools`
and are reserved for them (ESLint enforces it).

## Rules
- Controls come from `components/ui` or `components/shared`; raw `<button>`, `<input>` and friends fail lint.
- `className` on a primitive is for layout only. Colours come from tokens, never literals.
- One primary button per card or form. Destructive only for deletes. Icon-only buttons need a `label`.
- Sentence case. Mono only for code, terminal output, ids and URLs.
- Settings that change what an agent may do never change on an arrow or letter key alone.

## Type and motion
- Plus Jakarta Sans for UI, IBM Plex Mono for code.
- Tools page motion: `--ease-tools`, equalizer bars while speaking, sliding nav highlight.

## Constraints
- Works at 390px wide with no sideways page scroll; drawers become docked sidebars at `lg`.
- Touch targets must survive Android (Capacitor); respect safe-area insets.
- Changes to the Tools page must pass `scripts/tools-parity.mjs` against a baseline build.
