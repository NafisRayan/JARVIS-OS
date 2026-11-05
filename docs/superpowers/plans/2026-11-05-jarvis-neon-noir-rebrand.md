# JARVIS Neon Noir Rebrand — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline, this session) to implement task-by-task. Steps use checkbox syntax.

**Goal:** Restyle every JARVIS surface to the approved "neon noir" design (spec: `docs/superpowers/specs/2026-11-05-jarvis-neon-noir-rebrand-design.md`) with zero functional changes.

**Architecture:** All color/radius/motion flows through `:root` tokens + `@theme inline` in `globals.css`; components consume semantic Tailwind classes. So: retoken first, then component-level edits in `ChatClient.tsx`, then light CTA touch-ups on the three standalone pages, then visual verification.

**Tech:** Next.js App Router, Tailwind v4, CSS custom properties, Material Symbols Rounded.

---

### Task 1: Retoken `src/app/globals.css`

- [ ] Swap `:root` palette to the spec table; delete `--bubble`; add `--grad-brand`, `--glow`
- [ ] Update `@theme inline`: drop `bubble` mapping, add `grad`/`glow` if needed; radii sm 8 → 3xl 28; `--default-transition-duration: 250ms`
- [ ] Font: `--font-sans` and `body { font-family }` → `"Plus Jakarta Sans", system-ui, sans-serif`
- [ ] Type utilities: `text-display/heading/greeting` get 700 weight + `-0.02em` tracking
- [ ] Add utilities: `grad-brand`, `glass`, `hero-aurora`, `orb`, `orb-halo`, `orb-idle`, `orb-live`; keyframes `orb-breathe`, `orb-pulse`; `prefers-reduced-motion` guard
- [ ] Remove `eq` keyframes + `.eq-bar`
- [ ] `menu-elevated` keeps black shadows (works on near-black)

### Task 2: `src/app/layout.tsx` + `public/manifest.json`

- [ ] Font link → `Plus+Jakarta+Sans:wght@400..800&display=swap`
- [ ] `themeColor` + manifest `theme_color` → `#070709`

### Task 3: ChatClient chrome — header, sidebar, logo

- [ ] `LogoTile`: `text-link` → `grad-brand` filled white spark on gradient tile? No — spark glyph itself gradient: wrap `<span className="grad-brand bg-clip-text text-transparent">` is wrong for SVG `fill: currentColor`; instead give spark `text-accent` pink fill. Decision: `LogoTile` → `text-accent`
- [ ] Sidebar "New chat": `bg-surface` → outlined `border border-border hover:bg-surface-hover`
- [ ] Header avatar "J" and micPaused chip: replace `bg-accent-soft text-on-accent-soft` usages (avatar → `grad-brand text-white`; paused mic chip → `bg-accent text-white`)
- [ ] Icon additions: `Image` ("image"), `ChevronRight` ("chevron_right")

### Task 4: Home landing (empty-state rewrite in `ChatClient.tsx`)

- [ ] Add `TOOLS` const (image studio / deep research / news cards) and `inputRef` for the composer textarea
- [ ] Replace `empty ?` main block: aurora hero → greeting + "Create, explore, be inspired"; composer pill; tool-card row (image → prefill input + focus; research → setMode("research") + focus; news → send template prompt); History section listing `sessions` with gradient chips (`filter: hue-rotate`), message-count subtitle, chevron, click loads session (same as sidebar behavior)
- [ ] Hide History block when `sessions.length === 0`

### Task 5: Chat surface

- [ ] User bubble + interim bubble: `bg-bubble … text-foreground` → `grad-brand … text-white` (both occurrences of `bg-bubble`)
- [ ] Assistant reply: wrap markdown + sources + quiz in `rounded-3xl border border-border bg-surface px-5 py-4`; actions row moves inside with `mt-3 border-t border-border pt-3`; streaming logo tile stays outside above card
- [ ] Mode-picker active chip: `bg-accent text-white` → `grad-brand text-white`
- [ ] Composer: mic + send buttons → `grad-brand text-white hover:opacity-90` (disabled: `opacity-40`)

### Task 6: Voice screens

- [ ] Session: replace EQ-bars block with orb (`orb-halo` + `orb` with `orb-live`/`orb-idle` by `listening || speaking`); status line under it
- [ ] Controls row: left = TTS mute (`muted`/`setMuted`, Icon.Volume `muted={muted}`), center = big gradient mic (`toggleMicPaused`, h-20 w-20, `opacity-40` when paused), right = ✕ end (surface circle, border) — replaces old accent square button
- [ ] Picker/Onboarding: "Confirm" + primary buttons → gradient

### Task 7: Standalone pages (data, settings, login)

- [ ] Primary CTAs (`bg-accent … hover:bg-accent-hover` on Add/Remember/Save/Sign-in style buttons) → `grad-brand text-white hover:opacity-90`
- [ ] No structural changes; cards inherit new radii/colors

### Task 8: Verify

- [ ] `npm test` green (no logic touched)
- [ ] Browser at 393×852: home, conversation (user gradient + assistant card), sidebar drawer, /data, /settings, voice session orb — screenshots inspected
