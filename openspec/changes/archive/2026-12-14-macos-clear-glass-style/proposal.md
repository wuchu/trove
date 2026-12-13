# Proposal

## Why

The native glass backend has shipped on the default `NSGlassEffectViewStyleRegular` material, and the chrome then paints a ~61% opaque tint over it. The result reads as milky frosted glass rather than the clear Liquid Glass variant the product wants: the desktop backdrop barely shows through and the surface looks washed-out. macOS 26 exposes `NSGlassEffectViewStyleClear` for exactly this clearer look; the app should adopt it and retune the chrome tint so the change is actually visible.

## What Changes

- Render every native glass region (title band, toolbar/address rows, docked chat column, floating chat window) with `NSGlassEffectViewStyleClear` instead of the default regular style.
- Restore the `style` option in the native glass region API (`addRegion` / `setRegionOptions`) so the style is passed from JS, guarded by `respondsToSelector`, and defaults to regular on fallbacks.
- Lower the native region tint alpha (0.22 → ~0.10) and the chrome CSS tint (~61% → ~40%) so the clear material reads through instead of being covered by a flat tint; brighten the chrome edge highlight to keep surface separation.
- Keep the chat canvas tint and every chat content surface at their current high opacity so messages, approvals, timeline rows, and the composer stay legible.
- Report and log the active material style, and extend the manual glass check to render regular and clear regions side by side for visual sign-off.
- Unchanged: region geometry, hit-testing, traffic lights, vibrancy fallback below macOS 26, Reduce Transparency, fullscreen teardown, theme switching, and layout.

## Capabilities

### New Capabilities

None. The change adjusts an existing capability.

### Modified Capabilities

- `desktop-liquid-glass`: adds the clear material style requirement (native style selection, retuned chrome tint, retained chat content opacity, fallback behavior) on top of the existing native-material, readability, and degradation requirements.

## Impact

- **Native addon** (`packages/desktop/native/window-order`): set the glass style from region options; requires `pnpm build:native`, no hot reload.
- **Main process** (`packages/desktop/src/window/glass.ts`, `main.ts`): pass style and the lower tint alpha through region options; log the active style.
- **UI theme** (`packages/ui/src/theme/tokens.ts`, `packages/ui/src/styles/global.css`): retune `GlassChromeTint` and `GlassEdge` for both themes; `GlassChatTint` stays high-opacity.
- **Verification**: theme-token consistency test, `check:glass` script extended to compare styles; manual visual check over light/dark and busy wallpapers.
- **Specs**: one delta spec modifying `desktop-liquid-glass`; note that the in-flight `desktop-internal-pages` change also touches this capability and both deltas must be reconciled at archive time.
