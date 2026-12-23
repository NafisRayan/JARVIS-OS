# shadcn/ui rebuild of /os and /basic — design

## Intent
One shared primitive layer (`src/components/ui`, stock shadcn/ui on Radix) behind both skins, so
buttons, inputs, selects, dialogs, badges, tabs, switches, tooltips and toasts are never re-declared per view.

## Goals / non-goals
- Goals: every raw control in `/os`, `/basic`, Code/Browser studios, login/pair pages goes through `ui/*`;
  `/os#/tools` stays 100% visually identical; tsc, eslint, vitest green at every commit.
- Non-goals: redesign, new features, theme changes, touching the security work on the cron branch.
- Anti-goal: a visible change anywhere on /os#/tools.

## Constraints
- Next.js 16 / Tailwind 4 / React 19; `package-lock.json` must keep the `@emnapi/*` entries
  (new lock entries were merged surgically, existing entries byte-identical).
- Existing token names (`muted`, `accent`, `input`…) collide with shadcn names, so shadcn semantic tokens
  (`primary`, `popover`, `card`, …) were added alongside and primitives use `surface`/`border`/`link`.

## Approaches considered
1. Replace skins with stock shadcn styling — rejected, breaks the pixel-identical constraint.
2. **Stock shadcn primitives + skin variants (`bare`, `os*`) + skin kits built on them — chosen.**
   Skin look is passed via `className`/variants; behaviour comes from Radix.
3. Leave custom components, add shadcn only for new work — rejected, doesn't meet "A to Z".

## Phases
1. deps + primitives; 2. Tools overlay + chrome (verified by computed-style snapshot, 2387 nodes, grid+list);
3. SelectMenu/Confirm/FilePick re-based on Radix Select/AlertDialog; 4. /os views; 5. /basic views;
6. Code/Browser/shared parity/login pages; 7. full verification.

## Verification
Tools page: DOM computed-style + geometry snapshot vs baseline (only live clocks differ).
tests/ui-select updated deliberately for Radix roles; tests/ui-confirm unchanged.
