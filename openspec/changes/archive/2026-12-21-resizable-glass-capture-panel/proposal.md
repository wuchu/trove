# Proposal

## Why

The Capture panel is the working surface for saved media and scan candidates, but it is pinned to a hard-coded 320px and painted as an opaque console panel. On a wide window the 320px strip wastes space and makes the two-column gallery cramped; on a narrow window it cannot shrink to give the page room. Visually, the opaque grey panel sits directly below the black glass toolbar and breaks the window's material language.

## What Changes

- The Capture panel gains a vertical drag divider on its leading edge. Dragging resizes the panel horizontally and the page content view with it. The panel has a 280px minimum width, keeps at least 480px of page content while the window allows it, and never exceeds 720px.
- The panel's preferred width becomes part of the persisted panel state, defaulting to 320px so existing installs look unchanged. Window resizes clamp the effective width without discarding the preferred width; widening the window restores it. Double-clicking the divider resets the panel to 320px.
- The panel background and a new sticky header (title plus Start/Stop) render over the same native Liquid Glass material as the toolbar, using the toolbar's theme-aware tints. Dark theme shows the black glass look; light theme uses the light variant. Opaque glass backends, Reduce Transparency, and fullscreen keep the current opaque panel.
- **BREAKING** (behavioral): the Capture panel is no longer fixed at 320px and no longer paints an opaque background while glass is active. Layout, backdrop, and glass-region geometry now include the panel column.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `desktop-browser-shell`: the "Collapsible side panels" requirement drops the fixed 320px width in favor of a drag-resizable, persisted preferred width with a minimum, a content-width floor, and a maximum.
- `desktop-liquid-glass`: the glass region inventory and layout-geometry requirement add the Capture panel column as a first-class glass region alongside the chrome and docked chat.

## Impact

- `packages/desktop/src/window/layout.ts` — capture width becomes an option with min/max clamps; layout exposes the capture rectangle and stops covering it with the opaque backdrop.
- `packages/desktop/src/window/glass-regions.ts` — new `capture` region derived from the capture rectangle.
- `packages/desktop/src/main.ts` — capture view transparency, capture width preference load/normalize/persist, new IPC handler, layout and glass sync.
- `packages/desktop/src/ipc/contract.ts`, `packages/desktop/src/preload.ts`, `packages/ui/src/bridge/types.ts` — `capturePanelWidth` preference and the panel-width IPC channel.
- `packages/ui/src/capture/CapturePanel.tsx` — drag divider, sticky glass header, glass-state subscription for body classes.
- `packages/ui/src/styles/shell.css` — glass-mode panel surfaces, divider affordance, sticky header.
- `packages/i18n` — divider accessible label (en + zh).
- Tests: layout, glass-region, IPC-contract, and panel-width clamp suites.
- No VFS, storage, capture-pipeline, or native glass addon change; the existing region API already supports an additional region.
