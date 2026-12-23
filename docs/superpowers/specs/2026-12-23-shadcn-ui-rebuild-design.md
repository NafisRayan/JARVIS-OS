# shadcn/ui rebuild

> Update: `/basic` has since been removed. The app is served at `/`, `components/os/*` moved into `shell`,
> `tools`, `chat`, `data` and `settings`, and the `os*` tokens and variants are now `tools*`.

## Decision
Everything uses the default shadcn/ui look (new-york, neutral, dark and light). The one exception is
`/os#/tools` and the floating /os nav, which must look exactly as before the rebuild.

A first pass kept the old look through an unstyled `bare` variant. It was dropped because the styling
stayed hardcoded in the views.

## Layers
- `src/components/ui`: official shadcn source. Local additions: `os*` variants on Button, Input and Badge
  (Tools page only), `type="button"` as Button's default, accessible names on Slider and Progress,
  and the toast theme read from `<html data-theme>`.
- `src/components/shared`: compositions both UIs repeat (kit, select-menu, confirm, file-pick, topic-nav).
- `src/components/data`, `src/components/settings`: one set of sections. The /os and /basic views are shells.
- Views pass layout classes only. ESLint rejects raw controls outside `ui/`.

## Checks
Run these against a server with a throwaway database (`LOCAL_DB_PATH`), never real data:
- `scripts/tools-parity.mjs`: computed styles, geometry and screenshots of /os#/tools against a baseline build
  (original: `ffaf0e1`), in dark and light.
- `scripts/ui-sweep.mjs`: every view, desktop and mobile, dark and light; fails on page errors and overflow.
- `scripts/ui-flows.mjs`: login, setup, chat, pickers, menus, sheets, settings autosave, undo.

## Lockfile
Never regenerate `package-lock.json` with a plain `npm install` on Windows: it drops the `@emnapi` entries and
breaks Linux CI. New packages were added to it by hand.
