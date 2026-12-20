# Proposal

## Why

The Capture panel now renders as the toolbar's black Liquid Glass surface, while the Copilot chat surfaces still paint a fully clear canvas (docked) or a regular frosted window (floating). The three surfaces sit next to each other in the same window, so the mismatch reads as two different products; a routine in-progress change had also started pushing the floating window toward frosted, opposite to where the product is heading.

## What Changes

- The docked chat column and the floating Copilot window both render over the same theme-aware surface as the Capture panel and the highlighted tab: the chrome field tint stacked with the black band (`--glass-chrome-tint` + `--chrome-band-surface`). Dark theme shows the black glass look, light theme the light variant.
- The floating Copilot window reverts from the regular (frosted) Liquid Glass material to the clear material used by every other region, and the frosted-starting change `copilot-blur-material` is dropped (deleted, never archived).
- Chat content cards, bubbles, timeline rows, and the composer keep their existing high-opacity surfaces over the tint, so messages stay legible.
- The now-unused `--glass-chat-tint` and `--glass-panel-tint` tokens are removed from both themes, the CSS variable contract, and the palette tests.
- Glass-unavailable, Reduce Transparency, and fullscreen keep the existing opaque chat surfaces.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `desktop-liquid-glass`: a new requirement pins the chat glass tint — docked column and floating window render over the same panel tint as the Capture panel, on the clear material, with high-opacity content surfaces.

## Impact

- `packages/desktop/src/chat-host/chat-window.ts` — drop the `'regular'` style override when creating the floating window's glass controller.
- `packages/desktop/src/window/glass.ts` — the optional style argument stays; no native change.
- `packages/ui/src/chat/styles.css` — glass-mode surface stacks `--glass-chrome-tint` and `--chrome-band-surface`; reduced-transparency fallback unchanged.
- `packages/ui/src/theme/tokens.ts`, `packages/ui/src/styles/global.css`, `packages/ui/test/theme-tokens.test.ts` — remove `--glass-chat-tint` and `--glass-panel-tint` from both palette blocks and the contract.
- Tests: theme-token contract; a chat CSS wiring assertion for the tab-matched surface.
- No IPC, VFS, storage, or native addon change. Visual result still follows the resolved theme and the existing glass fallback states.
