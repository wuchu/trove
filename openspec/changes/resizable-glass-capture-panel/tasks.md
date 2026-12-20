# Tasks

## 1. Width state and host layout

- [x] 1.1 Add `capturePanelWidth` to `AppPreferences` in `packages/desktop/src/ipc/contract.ts` and `packages/ui/src/bridge/types.ts`, with load-time normalization (finite, default 320, clamped 280–720) next to `captureOpen`; verify `pnpm --filter desktop test` passes `ipc-contract.test.ts`.
- [x] 1.2 Extend `packages/desktop/src/window/layout.ts`: `LayoutOptions.captureWidth`, min 280 / content floor 480 / max 720 clamps, `ViewLayout.captureRect`, and `backdrop.width` ending at `contentRight`; verify `layout.test.ts` covers default, minimum, maximum, too-narrow window, and backdrop exclusion.
- [x] 1.3 Add the `desktop:capture-panel-width` channel (`{ width, commit }`) to the contract, preload, and bridge types; the main handler clamps, calls `layout()`, and persists only when `commit` is true; verify `ipc-contract.test.ts` knows the channel and `pnpm --filter desktop test` passes.
- [x] 1.4 Thread the effective width through `layout()` and `layoutCapturePanel()` so window resizes clamp without rewriting the preference; verify the new layout tests plus `pnpm --filter desktop build` (or root build) succeeds.

## 2. Capture panel glass region

- [x] 2.1 Add a `capture` region to `packages/desktop/src/window/glass-regions.ts` derived from `captureRect`, present only while the panel is open on a page tab; verify `glass.test.ts` covers presence, removal, docked-chat adjacency, and non-overlap with chrome/chat.
- [x] 2.2 Make `captureView` transparent in `packages/desktop/src/main.ts` and include the panel region in the existing glass sync path; verify `pnpm --filter desktop test` passes and the built app shows material through the panel column.

## 3. Panel header and resize divider (renderer)

- [x] 3.1 Restructure `packages/ui/src/capture/CapturePanel.tsx` so the title and Start/Stop live in a sticky header above a scrollable body, with matching `#capture` layout CSS in `packages/ui/src/styles/shell.css`; verify in the dev app that the header stays visible while the log and candidates scroll.
- [x] 3.2 Add the leading-edge divider (6px, `role="separator"`, `cursor: col-resize`) with pointer capture, rAF-throttled `api.capturePanelSetWidth({ width, commit: false })`, commit on pointer-up, double-click reset to 320, and Escape restoring the starting width; verify in the dev app that dragging tracks the pointer and the page resizes in the same amount.
- [x] 3.3 Add the divider accessible label to `packages/i18n` en and zh locales; verify `translate.test.ts` stays green and the dev UI shows no missing-key placeholders (clear stale Vite i18n prebundle if needed).
- [x] 3.4 Subscribe the panel to `getGlass` / `onGlass`, toggle `window-glass` / `glass-liquid` on `document.body`, and add the theme-aware translucent panel tint plus sticky-header surface in `shell.css` (opaque fallback unchanged); verify `theme-tokens.test.ts` passes and the dev app shows black glass in dark theme and the light variant in light theme.

## 4. Integration verification

- [x] 4.1 Run the full workspace checks — `pnpm test`, `pnpm lint`, `pnpm build` — and confirm they pass.
- [x] 4.2 Live pass on an isolated test-profile instance: drag resize, minimum-width clamp (280), maximum clamp with a docked chat, double-click reset (320), width persisted across a relaunch (360 → 360), dark and light glass tints, header pinned over scrolling content, and no pane seam line visible above the panel. Window-resize clamping and the Reduce Transparency / fullscreen fallback are covered by unit tests; re-check them on the restarted dev window.

## Workflow follow-up

- Restart the running dev session to load the new main/preload code, then re-check window-resize clamping, Reduce Transparency, and fullscreen on the real window.
- Run `openspec validate resizable-glass-capture-panel` (the inherited long MODIFIED requirement keeps a `--strict` warning).
- Archive the change after review and verification.
