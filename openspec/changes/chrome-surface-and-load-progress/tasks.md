# Tasks

## 1. Chrome surface and tab chips

- [x] 1.1 Replace the retired glass tab tokens with `ChromeBandSurface`, `ChromeBandInk`, and `TabRestSurface` in `packages/ui/src/theme/tokens.ts`, `packages/ui/src/styles/global.css` (both theme blocks and the `prefers-color-scheme` fallback), and the pinning assertions in `packages/ui/test/theme-tokens.test.ts`; tune the chrome tint behind the chips to `#E3E2DD99` / `#00000080` and verify `pnpm --filter ui test` passes
- [x] 1.2 In `packages/ui/src/styles/shell.css`, paint the active chip and the address row from `--chrome-band-surface` with `--chrome-band-ink`, paint inactive chips from the grey `--tab-rest-surface` with theme-muted ink, hover as the interactive fill stacked over the rest grey, switch the active chip's controls and fallback tile to light ink, and remove the glass-specific tab rules and their reduced-transparency overrides
- [x] 1.3 In `packages/ui/src/styles/shell.css`, remove the address field's border in every state (base, focus, glass, reduced transparency) while keeping the radius, height, padding, and permission clearance
- [x] 1.4 Paint the address row as the chrome field plus the black band layered on top (same field as the title band) in every mode, and switch the toolbar's navigation, find, capture, and tools controls to translucent light ink with white hover fills

## 2. Address-field load progress

- [x] 2.1 Add the additive `loadProgress` field (0–1) to `NavigationState` in `packages/desktop/src/ipc/contract.ts`, seed it in the main-process `state` initializer, and include it in `COMPARED_KEYS` in `packages/desktop/src/browser/navigation-state.ts`; extend the `base` snapshot in `packages/desktop/test/navigation-state.test.ts` (owned by the in-flight stabilize change — re-read it first) and cover a progress-only change plus an identical snapshot
- [x] 2.2 Publish checkpoint values in `packages/desktop/src/main.ts`: 0.08 on `did-start-loading` only when the prior snapshot was not loading, 0.55 in the active-tab `did-navigate` branch, 0.75 in `dom-ready` (guarded by `isActiveTab` and `!tab.loadingErrorPage`), 0.92 from a new main-frame `did-frame-finish-load` handler, 1.0 in `did-stop-loading` and `showError`; set 0.08/0 in `publishActiveTabState` by `isLoading()`, leave `refreshNavigationState` and the ERR_ABORTED path untouched; verify `pnpm --filter desktop test` passes
- [x] 2.3 Render the progress overlay in `packages/ui/src/shell/Shell.tsx`: one absolutely positioned `span` inside `.address-field` before the input, clipped to the capsule, `pointer-events: none`, accent alpha ≤ 12%; on completion drive it to 100% and fade over ~240ms, reset before the next load without a visible unwind, and disable tweening/fading under `prefers-reduced-motion`; verify with a small pure helper plus `packages/ui/test/` coverage
- [x] 2.4 Coalesce rapid loading epochs: extend `packages/ui/src/shell/load-progress.ts` to `hidden → loading → completing (hold extent) → fading → hidden` keyed by the active tab id, resume a restart inside the ~600 ms window from the held extent with `Math.max`, treat a restart from `fading`/`hidden` as a fresh cycle with a one-frame transition snap, and gate the window/fade with component timers plus `is-completing`/`is-fading` styles; update `packages/ui/test/load-progress.test.ts` for resume, fresh restart, and tab-key reset; also publish `Math.max(state.loadProgress, 0.08)` from `loadTabUrl` when a navigation starts mid-load
- [x] 2.5 Smooth the displayed extent (design Decision 4): add `packages/ui/src/shell/use-load-progress.ts` — per-frame exponential approach to the published target (τ ≈ 120 ms), ~1%/s creep capped at 99% while loading, writes of `--address-progress` directly on the layer ref so React renders only on phase changes, a 120 ms fade-in on start, a ~150 ms fill followed by the 200 ms fade on settle, and direct target application under reduced motion; switch the wash in `packages/ui/src/styles/shell.css` to `transform: scaleX()` with `transform-origin: left` instead of `width`, and cover the pure easing/creep helper in `packages/ui/test/load-progress.test.ts`

## 3. Verification

- [ ] 3.1 In the `development` profile, check both themes with glass active and with `BMR_GLASS_STYLE=regular`, plus Reduce Transparency: the active tab reads as a strong semi-transparent black chip with light ink, inactive tabs as weaker grey chips, hover and close affordance still behave, and the address capsule shows no border or focus ring in any state; capture app-window-only screenshots
- [ ] 3.2 Check the address progress on a fast page, a deliberately slow page, a redirect-heavy site (e.g. a login/SSO hop or an `http→https` redirect), a failed navigation, an internal `trove://` page, and while editing the address mid-load; confirm rapid epochs read as one continuous bar, no pointer interception, no text-contrast regression, and no stale partial bar
- [x] 3.3 Run `pnpm test` and `pnpm lint` from the repo root and confirm both pass

## 4. Workflow follow-up

- [ ] 4.1 Land after `stabilize-omnibox-during-load` is archived (same `main.ts` / `Shell.tsx` regions); re-read those regions before editing
- [ ] 4.2 Validate the change, sync the three delta specs into `openspec/specs/`, and archive it
