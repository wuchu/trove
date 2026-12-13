# Design

## Context

See `proposal.md` — Why. The material stack today, from top to bottom: the chrome `WebContentsView` paints `--glass-chrome-tint` (61% alpha) over an `NSGlassEffectView` created with no explicit `style`, which therefore defaults to regular and receives a native tint of `#EFEFEE` / `#1F1F1F` at 22% alpha (`REGION_TINT_ALPHA` in `packages/desktop/src/window/glass.ts`). The window is transparent, so the material samples the desktop.

Relevant constraints:

- The macOS 26 AppKit header exposes only `NSGlassEffectViewStyleRegular` and `NSGlassEffectViewStyleClear`; `style` is a settable property. `effectIsInteractive` exists only on macOS 27 and is out of scope.
- The addon is compiled with a deployment target older than macOS 26 and reaches the class at runtime, so any macOS 26 API must be set reflectively, like the existing `cornerRadius` / `tintColor` KVC calls.
- The floating chat window and the docked chat use the same `GlassRegionController`, so one style choice covers both.
- The readability requirement is satisfied by the CSS chat canvas tint and chat content surfaces, not by the material.

## Goals / Non-Goals

**Goals:**

- Make the clear style the default Liquid Glass material on macOS 26+, with a visible, perceptible desktop backdrop through chrome.
- Keep a single source of truth for chrome tint tokens and one style setting shared by main-window and chat regions.
- Keep the change reversible at runtime for visual comparison (diagnostic env override), without a rebuild.

**Non-Goals:**

- Retuning chat content surfaces; they keep their high-opacity backgrounds.
- Per-region styles (e.g. clear chrome but regular chat) — one style for every region.
- `effectIsInteractive`, glass morphing/containers, per-corner radii, or macOS 27-only APIs.
- Changing region geometry, hit-testing, traffic lights, or fullscreen behavior.

## Decisions

### Decision 1: `style` travels with region options, not as a constant in the addon

`addRegion` / `setRegionOptions` gain an optional `style: 'regular' | 'clear'` read by the existing optional-string helper. `applyEffectOptions` applies it only when the effect responds to `setStyle:` (KVC `@(1)` for clear, `@(0)` for regular); `NSVisualEffectView` ignores it. The JS controller resolves the style once (`resolveGlassStyle()`) from `BMR_GLASS_STYLE` (`clear` default: any value other than `regular` maps to clear) and includes it in every `optionsFor()` result.

Alternatives considered:

- **Hard-code clear in `createGlassEffectView`** — simplest, but leaves no way to A/B against regular in the running app and no place to report the active style.
- **Compile-time availability check** — the SDK used for the addon may be older than 26; runtime reflection is the established pattern here.

### Decision 2: Retune chrome tints, leave chat alone

Starting values, to be validated visually:

| Token | Light now → proposed | Dark now → proposed |
| --- | --- | --- |
| Native region tint | `#EFEFEE` @ 0.10 | `#000000` @ 0.10 |
| `GlassChromeTint` | `#EFEFEE9C` → `#EFEFEE66` | `#1F1F1F9C` → `#000000A6` |
| `GlassEdge` | `#FFFFFFB3` → `#FFFFFFCC` | `#FFFFFF24` → `#FFFFFF33` |
| `GlassChatTint` | `#EFEFEEB8` (unchanged) | `#1F1F1FB8` (unchanged) |
| `GlassAddressTint` | new `#FFFFFF8C` | new `#2E2E2E99` |
| `GlassHighlight` | unchanged | unchanged |

Rationale: with regular style, the material contributed most of the frosting and the 61% CSS tint only colored it. With clear style the material contributes little, so the CSS tint must drop to ~40% or the result still reads as a flat milky band. The chat canvas stays high-opacity because chat content sits on it; the edge highlight is raised to preserve the surface separation scenario (active tab attached to toolbar).

### Decision 3: Report the material style in glass state

`GlassState` gains `materialStyle: 'clear' | 'regular' | 'classic' | 'none'` — `classic` for the visual-effect fallback, `none` for opaque. `resolveGlassState` stays pure and maps its inputs, so the unit test covers the clear case without native calls. The value is logged once at startup next to the existing backend log.

Alternative considered: derive style in the renderer from `backend` — cannot distinguish clear from regular, and the spec requires the reported state to identify clear.

### Decision 4: Verification path

- Extend `packages/desktop/scripts/check-glass.cjs` to add one regular and one clear region side by side with fixed frames, and log `style` per region.
- `BMR_GLASS_STYLE=regular pnpm dev` gives an in-app A/B without rebuilding the addon.
- Manual pass: light and dark themes, a high-contrast photo wallpaper, docked and floating chat, Reduce Transparency, fullscreen.
- Unit tests: `resolveGlassState` maps style per backend; `optionsFor` plumbing is covered indirectly by keeping the controller constructor signature honest.

## Risks / Trade-offs

- [Clear chrome over a busy light wallpaper lowers text contrast] → CSS tint floor (~40%) plus edge highlight; manual contrast check in both themes; raise `GlassChromeTint` a notch if titles struggle.
- [Clear style may render the `tintColor` differently than regular] → the CSS tint already carries most of the backing; if native tint barely shows, treat it as decoration and rely on CSS.
- [Two tint layers (native + CSS) make presets hard to reason about] → keep the native alpha low and fixed; tune only CSS after the first visual pass.
- [Deltas for `desktop-liquid-glass` also modified by in-flight `desktop-internal-pages`] → both deltas are additive to different sections in this change; reconcile at archive time, this change's requirement is a new block.
- [Native change cannot hot reload] → `pnpm build:native` + app restart is part of every verification loop; the env override avoids repeated addon rebuilds when only the style choice differs.

## Migration Plan

No data or session migration. Rollback is switching the style back to `regular` (env or code) and restoring the tint tokens; the addon API addition is backward compatible (absent `style` keeps regular).
