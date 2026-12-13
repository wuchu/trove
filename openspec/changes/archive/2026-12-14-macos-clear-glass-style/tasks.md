# Tasks

## 1. Native material style

- [x] 1.1 Add an optional `style` string to the `addRegion` / `setRegionOptions` option parsing, thread it through `applyEffectOptions`, and apply `NSGlassEffectViewStyleClear` / `Regular` only when the effect responds to `setStyle:`; verify `pnpm --filter desktop build:native` compiles without warnings.
- [x] 1.2 Confirm the `NSVisualEffectView` fallback ignores `style` and still builds; verify `pnpm --filter desktop check:glass` runs and logs a per-region style field.

## 2. Controller and reported state

- [x] 2.1 In `packages/desktop/src/window/glass.ts`, add the `GlassStyle` type and `resolveGlassStyle()` (env `BMR_GLASS_STYLE`, default `clear`, `regular` opt-in), include `style` in every region option, and lower `REGION_TINT_ALPHA` to 0.10; verify `pnpm vitest run packages/desktop/test/glass.test.ts` passes.
- [x] 2.2 Extend `GlassState` with `materialStyle: 'clear' | 'regular' | 'classic' | 'none'`, map it in `resolveGlassState`, and log it at startup next to the backend line; verify the unit test covers clear/classic/none and the dev launch log shows the style.

## 3. Chrome tint retune

- [x] 3.1 Update `GlassChromeTint` and `GlassEdge` in `packages/ui/src/theme/tokens.ts` and both theme blocks of `packages/ui/src/styles/global.css` (chat tint unchanged); verify `pnpm vitest run packages/ui/test/theme-tokens.test.ts` passes.
- [x] 3.2 Run the app with a high-contrast photo wallpaper in light and dark themes, docked and floating chat, and confirm: backdrop is perceptible through chrome, tab titles and address text stay legible, active tab still reads attached to the toolbar; capture window-only screenshots for the PR and delete them afterward.

## 4. Verification and tooling

- [x] 4.1 Extend `packages/desktop/scripts/check-glass.cjs` to create one regular and one clear region side by side with fixed frames and log their styles; verify the script exits 0 and the output shows both styles.
- [x] 4.2 Run `pnpm test` and `pnpm lint` at the repo root and confirm both pass; manually toggle `BMR_GLASS_STYLE=regular` to confirm the env override switches the material without rebuilding the addon.

## Workflow follow-up

- Archive the change after review; reconcile the `desktop-liquid-glass` delta with the in-flight `desktop-internal-pages` change before syncing specs.
- Verify the archived spec and that the main spec's `desktop-liquid-glass` requirement set includes the clear style.
