# Proposal

## Why

The chrome's tab treatment has drifted through the visual pass: the active tab used to paint an extra glass highlight that read brighter than the address row, and the unified "one sheet" attempt left the tabs too close to the chrome surface. The product direction is now explicit chips — a strong semi-transparent black active tab and weaker semi-transparent grey inactive tabs — so the current tab is unmistakable at a glance in both glass and opaque modes. The address capsule also carries a 1px border that the product no longer wants: the shape should be defined by its fill alone. Separately, navigation gives no progress feedback in the address area: the reload button turns into a stop icon and the tab shows a spinner, but the user cannot tell how far an address-bar navigation has got, and redirect-heavy sites currently flash a full progress bar per loading epoch.

## What Changes

- Tabs render as translucent chips in both glass and opaque modes: the active tab shares the address row's semi-transparent black fill with light ink, inactive tabs paint a semi-transparent grey with theme-muted ink, and hover stacks a translucent interactive fill. The toolbar's navigation, find, capture, and tools controls use translucent light ink; the active tab's controls invert to light ink as well. Every chrome surface control stays legible on the dark band.
- Replace the glass-only tokens (`--glass-highlight`, then `--glass-tab-rest`) with `--chrome-band-surface` and `--chrome-band-ink` in the theme contract; the tabs and the address row share one fill, and the title band tint is tuned so that fill reads on both themes.
- The address capsule drops its border in every state (rest, focus, glass, reduced transparency); radius, padding, permission-badge clearance, and overlay measurement stay unchanged.
- The address capsule gains a subtle load progress in its background while the active tab is loading: a faint accent wash advancing from the leading end, driven by navigation lifecycle milestones, filled and faded out once the tab has been quiet for a short coalescing window. Rapid consecutive loads (redirect hops, script re-navigations, renderer swaps) read as one continuous indication instead of one bar per loading epoch. It never intercepts pointer input and never changes the address draft.
- Navigation state gains an estimated `loadProgress` value published at lifecycle checkpoints; the existing publish dedupe learns the new field.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `desktop-window-chrome`: the Chrome-style tab requirement is replaced by translucent tab chips (strong black active chip, weaker grey inactive chips) that apply in every mode.
- `desktop-liquid-glass`: the "surface distinction survives glass" scenario now relies on the tab chips painted over the chrome tint rather than a dimmed sheet.
- `desktop-omnibox`: the capsule surface becomes borderless in every state, and a new address-field load-progress requirement is added.

## Impact

- `packages/ui/src/styles/shell.css` — tab chip fills, active-chip ink for controls, borderless capsule, progress layer inside `.address-field`.
- `packages/ui/src/styles/global.css`, `packages/ui/src/theme/tokens.ts`, `packages/ui/test/theme-tokens.test.ts` — tab chip tokens and deepened chrome tint in both themes; remove the retired glass tab tokens.
- `packages/ui/src/shell/Shell.tsx` — render the progress layer from navigation state; a small pure reducer (`load-progress.ts`) with tests.
- `packages/desktop/src/ipc/contract.ts` — additive `loadProgress` field on `NavigationState` (0–1 estimate).
- `packages/desktop/src/main.ts` — publish progress at load checkpoints (`did-start-loading`, navigation commit, `dom-ready`, main-frame finish, `did-stop-loading`).
- `packages/desktop/src/browser/navigation-state.ts` + test — include `loadProgress` in the dedupe comparison.
- No new IPC channel, dependency, or storage change; existing contract tests stay valid with the additive field.
- Sequenced after `stabilize-omnibox-during-load`, which edits the same `main.ts` / `Shell.tsx` regions.
