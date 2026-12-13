# Tasks

## 1. Remove the tab strip / address row divider

- [x] 1.1 In `packages/ui/src/styles/shell.css`, delete the `box-shadow: inset 0 -1px 0 var(--glass-edge)` declaration from `body.window-glass #titleband` and the now-dead `box-shadow: none` from its `prefers-reduced-transparency` override; verify with `pnpm dev:desktop:ui` in glass mode that the computed `box-shadow` on `#titleband` is `none` and no line renders between the tab strip and the address row in light and dark themes.
- [x] 1.2 Confirm `grep -n "titleband" packages/ui/src/styles/shell.css` shows no remaining bottom border or inset shadow on the title band, and that `--glass-edge` is still referenced by the toolbar's bottom border.

## 2. Verification

- [x] 2.1 Run the app with a high-contrast wallpaper: the active tab still reads as attached to the toolbar, and the toolbar's bottom border (address row ↔ content) still renders in glass and opaque modes.
- [x] 2.2 Check the reduced-transparency setting and an opaque (non-glass) launch: no line appears between the tab strip and the address row in either.
- [x] 2.3 Run `pnpm lint` and `pnpm test` at the repo root and confirm both pass.

## 3. Remove the native glass pane seam

- [x] 3.1 In `packages/desktop/src/window/glass-regions.ts`, emit a single `chrome` pane spanning `TOOLBAR_HEIGHT` when the title band and address row share a width, and tile the L-shape (`chrome` left column plus `titlebar` strip above the chat column) when the chat is docked; verify `pnpm vitest run packages/desktop/test/glass.test.ts` passes with updated region expectations and no overlapping panes.
- [x] 3.2 Restart the dev app (`pnpm dev:desktop:ui` or the running stack's Electron) with glass active and verify no line renders between the tab strip and the address row in light and dark themes; window-only screenshots deleted afterwards.
- [x] 3.3 Dock the chat column and verify the only vertical seam is at the chat column boundary, with no horizontal seam between the tab strip and the address row.
- [x] 3.4 Run `pnpm lint` and `pnpm test` at the repo root and confirm both pass.

## 4. Remove the address row / page line

- [x] 4.1 In `packages/ui/src/styles/shell.css`, delete `#toolbar`'s `border-bottom` and the glass-mode and reduced-transparency `border-bottom-color` overrides; verify no toolbar border rule remains and `--glass-edge` is no longer referenced by the shell stylesheet.
- [x] 4.2 In `packages/desktop/src/window/glass-regions.ts`, extend the merged `chrome` pane two pixels under the content top so its bottom specular edge hides behind the content view; update the `glass.test.ts` height expectations and verify `pnpm vitest run packages/desktop/test/glass.test.ts` passes.
- [x] 4.3 Restart the dev app with glass active and verify no line renders between the address row and the page (pixel probe shows no bright row at the content top) while the tab strip/address row seam stays gone; window-only screenshots deleted afterwards.
- [x] 4.4 Run `pnpm lint` and `pnpm test` at the repo root and confirm both pass.

## Workflow follow-up

- Capture window-only before/after screenshots for review and delete them afterwards.
- Archive after review; reconcile with the pending `desktop-internal-pages` change when its "Chrome-style tabs" requirement lands in the main spec.
