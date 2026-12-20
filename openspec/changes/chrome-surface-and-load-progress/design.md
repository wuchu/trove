# Design

## Context

The chrome is two HTML bands inside one trusted view over one native glass pane: `#titleband` (44px, tabs) and `#toolbar` (52px, address row). See `proposal.md - Why` for the observed problem and the specs delta for the required behavior.

Facts that shape the approach:

- The first iteration removed the glass highlight so the active tab shared the chrome tint with the toolbar. The product then moved to explicit chips: the active tab shares the address row's black band, inactive tabs paint a semi-transparent grey, and the active state reads through both its darker fill and its light ink. The title band behind the chips stays lighter (the clear-glass tint) so the black band has an edge to sit against.
- `#titleband` still paints `--glass-chrome-tint` in glass (and its opaque surface otherwise); `#toolbar` paints the semi-transparent black address band in every mode, and the tab chips paint that same band, so the tab strip, the address row, and the capsule read as one dark-glass chrome family. The chrome tint behind the chips sets the contrast: light title band `#E3E2DD99`, dark title band `#00000080` (lighter than the old `#000000B8`, so the black band reads on dark).
- The address pill paints its own background (`--surface-input`, or `--glass-address-tint` in glass) and is borderless in every state; the capsule shape, permission padding, and overlay measurement are unchanged, and the progress visual sits inside the pill.
- Electron exposes no byte-level progress for a `webContents` navigation; the browser-standard approximation is lifecycle checkpoints (Chrome's own bar is an estimate). The current main-process state carries only `loading: boolean` (`NavigationState` in `ipc/contract.ts`), and `publishState` now dedupes on a key list (`browser/navigation-state.ts`).
- `stabilize-omnibox-during-load` (in progress) edits the same `main.ts` publish path and `Shell.tsx`; this change lands after it to avoid two deltas colliding in one file region.

## Goals / Non-Goals

**Goals:**

- Tabs render as translucent chips in both modes: the active tab is a strong semi-transparent black fill with light ink; inactive tabs are a weaker semi-transparent grey fill with muted ink; hover, hairline separators, and the close affordance keep working.
- The address capsule is borderless in every state (rest, focus, glass, reduced transparency) while keeping its radius, padding, and permission badge geometry.
- Address capsule: a subtle, non-blocking load progress while the active tab loads, coalesced across rapid loading epochs, filled and faded out once quiet, reduced-motion aware.
- Keep the palette contract honest: no dead token left behind.

**Non-Goals:**

- Byte-accurate progress, per-tab progress tracking, or a progress indicator anywhere beyond the active tab's address capsule (the tab spinner already covers background tabs).
- Changing the capsule geometry, permission badge placement, overlay measurement, or the chrome band tints beyond the tuned values.
- Suggestion overlay, capture, chat, or navigation-resolution behavior.

## Decisions

### 1. Active tab shares the chrome band; inactive tabs are grey chips

- `.tab.active` paints `--chrome-band-surface` with `--chrome-band-ink`; `.tab:not(.active)` paints `--tab-rest-surface` (a neutral semi-transparent grey) with the theme's muted ink, so inactive chips weaken without going black. Hover stacks `--interactive-hover` over the rest grey and brightens the ink.
- Values: band light `#00000033` (20%) / dark `#0000004D` (30%) with white ink; rest grey light `#8080801A` (10%) / dark `#80808026` (15%). The grey stays theme-agnostic because it composites over either title band as a mid-grey chip.
- The active tab and the address row must composite to the same color, which requires the same **field** under the band: the title band paints the chrome tint (or `--surface-frame` opaque), and `#toolbar` stacks that same field underneath its band image. Painting the band directly over the bare material (the first attempt) made the active tab visibly warmer/lighter than the toolbar — the "why is the active tab still different" report.
- Controls follow their chip: close/audio and fallback tiles use the theme ink on grey chips and translucent `--chrome-band-ink` on the active band; the hairline divider keeps the theme border line. The address capsule, find input, and permission badge keep their own surfaces above the band. The AI tab title mixes the accent toward the active ink.
- `GlassHighlight` and `GlassTabRest` are gone; `ChromeBandSurface`, `ChromeBandInk`, and `TabRestSurface` are the new entries in `ThemePalette`, `CSS_VAR_MAP`, both `global.css` theme blocks, and the pinning assertions in `theme-tokens.test.ts`.
- The chrome tint behind the chips sets the contrast: light title band `#E3E2DD99`, dark title band `#00000080`. Dark mode must be *lighter* than the band (`#0000004D` at the latest tuning); keeping the old 72% title band made the band indistinguishable from the chrome (the "no effect" report on a dark system).

*Alternative considered:* inactive chips sharing the black band with dimmed ink. Superseded by the product's "inactive tabs should stay grey" call.

*Alternative considered:* darkening the dark band instead of lightening the title band. Rejected: every candidate fill is already near-black, so the band needs a lighter field around it to read at all.

### 1b. The address capsule is borderless

- `#address` keeps its radius, height, padding, surface fill, and the permission-badge clearance, but drops the 1px border in every state; the glass and reduced-transparency overrides lose their border colors and the focus rule reduces to `outline: none`.
- Focus is therefore indicated by the caret and selection inside the capsule, not by a ring. The capsule fill alone defines the shape in both themes.

*Alternative considered:* keep the border and only drop it in glass. Rejected: the product asked for no border, and a mode-dependent border reads as a bug.

### 2. Progress is a lifecycle estimate owned by the main process

Publish `loadProgress: number` (0–1) on `NavigationState` at the checkpoints; the UI only renders.

| Checkpoint | Value | Source |
| --- | --- | --- |
| Load start | 0.08 | `did-start-loading`, only when the previous snapshot was not loading (a redirect re-fire keeps the current value) |
| Navigation committed | 0.55 | main-frame `did-navigate` |
| Document ready | 0.75 | `dom-ready` |
| Main frame finished | 0.92 | `did-frame-finish-load` (main frame only; this handler does not exist yet and is added by this change) |
| Stop | 1.0 | `did-stop-loading`, `showError` (failed loads and error pages) |

- Progress only moves forward within one load. The value stays at 1.0 after stop until the next load resets it, so the UI's completion fade is not undone by the follow-up `refreshNavigationState` publish — that function deliberately does not touch `loadProgress`.
- Active-tab activation (`publishActiveTabState`) sets `loadProgress` to 0.08 when the incoming tab is still loading and 0 otherwise, so switching to a mid-load tab shows a fresh bar. Non-active tabs never publish progress; their tab spinner covers them.
- ERR_ABORTED / superseded loads leave `loadProgress` untouched while publishing `loading: false`; the replacement navigation then starts from 0.08 because the prior snapshot was not loading.
- `loadProgress` joins `COMPARED_KEYS` in `browser/navigation-state.ts`; the dedupe still suppresses title/url-only noise, and one load publishes at most five snapshots. The in-flight `navigation-state.test.ts` snapshot fixture needs the added field.
- No new IPC channel — the existing state event carries the field; contract tests need the additive field only.

*Alternative considered:* indeterminate shimmer only. Rejected: the user asked for real-time progress; the checkpoint bar is the browser-standard approximation and still degrades to an indeterminate feel on slow pages.

### 3. The progress visual is an overlay layer inside the capsule

- Markup: a sibling `<span className="address-progress" aria-hidden="true">` inside `.address-field`, before the input, with the percentage in a custom property. The layer is absolutely positioned, clipped to the capsule (`border-radius: 999px; overflow: hidden`), `pointer-events: none`, and paints *above* the input at a low accent alpha (7–12%) with a soft leading edge, so the measured field rect, input tokens, permission badge, and focus ring are untouched.
- Four UI phases: `hidden` → `loading` → `completing` → `fading` → `hidden`. While `completing` the bar holds its last extent (no fill yet) for a coalescing window (~600 ms) — Electron reports multiple loading epochs per site visit (redirects, page script re-navigations, renderer swaps) and each stop/start pair must not read as a new bar. When the window elapses quietly, the bar fills to 100% and fades (timing in Decision 4); a load that starts inside the window resumes the same bar from its held extent (monotonic `max`).
- A load that starts while the bar is `fading` or `hidden` is a new logical cycle and restarts from the first checkpoint; the hook resets the displayed extent directly, so the fill never sweeps back from 100%. The coalescing state is keyed by the active tab id, so switching tabs never merges one tab's load into another's bar.
- Reduced motion: no width tween and no fade — hidden immediately once the coalescing window elapses.
- A small pure reducer (`packages/ui/src/shell/load-progress.ts`) owns the phase/extent transitions and is unit-tested; the component owns only the grace/fade timers.
- Main-process support stays minimal: `loadTabUrl` keeps `Math.max(current, 0.08)` when a navigation starts during an existing load, so published values never rewind even before the UI coalesces.

*Alternative considered:* restart the bar for every loading epoch. Rejected: on redirect-heavy sites the bar visibly disappears and reappears multiple times per visit, which is what prompted this requirement.

*Alternative considered:* restructure the pill so the wash paints under a transparent input. Rejected: it moves the border/background/focus contract onto the wrapper and touches the glass-address token path for no visual gain at ≤12% alpha.

*Alternative considered:* a 2px bottom hairline. Rejected by the user in favor of the background wash.

### 4. The displayed extent is interpolated per frame and creeps

Published checkpoints are a step function. On fast sites 0.55, 0.75, and 0.92 arrive within tens of milliseconds, so one CSS `width` transition is retargeted three times and reads as stepped jumps; the 0.92 extent then holds motionless for the rest of the load; and the completion flourish races its own fade (320 ms width tween vs. 240 ms opacity), so the bar disappears before it visibly reaches the end. The renderer therefore separates the published target from the displayed extent:

- A `useAnimatedProgress` hook (`packages/ui/src/shell/use-load-progress.ts`) owns the display value. Each frame eases it toward the target with an exponential approach (τ ≈ 120 ms), so an interrupted checkpoint continues from wherever the bar currently is instead of restarting a tween.
- While loading, the extent also creeps toward the next checkpoint at ~1%/s, capped at 99%: a stretch with no checkpoints still moves, and the bar never reads as complete before stop.
- The loop writes the CSS custom property directly on the layer ref; React re-renders only on phase and checkpoint changes, never per frame.
- The layer paints as `transform: scaleX()` over a full-width pseudo-element with `transform-origin: left` instead of animating `width`, keeping the wash on the compositor.
- Start: the layer fades in over 120 ms while the extent eases from 0 to its first checkpoint, so the bar grows in instead of popping at 8%.
- Completion (settle): the extent eases to 1 in ~150 ms and the 200 ms opacity fade starts once the fill is essentially complete. The phase machine is unchanged; the bar simply visibly fills before fading.
- Reset: a load that starts after the fade began resets the extent directly (Decision 3), so no unwind is ever animated.
- Reduced motion: the target applies directly — no tween, creep, or fade.

*Alternative considered:* keep the checkpoint values and only retune the CSS transition. Rejected: retargeting cannot remove the flat stretch at 0.92 or the fill-vs-fade race, and `width` animation stays off the compositor.

*Alternative considered:* interpolate in the main process. Rejected: it has no more information than the renderer, adds IPC traffic for a purely visual effect, and the UI still needs frame-level control for the fill-then-fade and the reset.

## Risks / Trade-offs

- **Glass loses the active-tab silhouette** → Inactive veils carry the hierarchy; validate over light/dark wallpapers that the active tab still reads as the tab continued into the address row. The base anatomy (rounded top corners) stays in the rules for the opaque mode.
- **Dark glass veils can be too subtle or too heavy** → Starting alphas are placeholders; tune `GlassTabRest` per theme during the manual pass. Text weight (`--fg` active vs `--muted` inactive) backs it up.
- **Hover regresses under the new glass veil selector** → Explicit glass hover rule plus manual hover check on inactive tabs in both themes.
- **The wash tints address text** → Alpha capped at 12%, no blur/shadow behind glyphs; verify contrast for both themes, glass and opaque, and with the permission badge present.
- **Estimated progress can stall near the end or lie on long-poll pages** → Same behavior as mainstream browsers; the bar fades only when quiet, never moves backward, and error navigations complete rather than showing a red/partial state.
- **Coalescing hides a genuine second load** → A restart inside the window parks the bar near its held extent until that load's own checkpoints catch up, the same "stuck near the end" behavior mainstream browsers show on slow second loads. A restart after the window is a fresh bar, so sequential user navigations still read as separate loads.
- **Grace window feels laggy on completion** → The fill-and-fade flourish starts ~600 ms after the last stop; tune the window during the manual pass (target: long enough to absorb redirect hops, short enough to feel immediate).
- **Per-frame interpolation burns CPU or re-renders React** → The loop writes only the CSS custom property on the layer ref, React renders only on phase changes, and the loop stops in `hidden`/`fading`; confirm in the performance panel that it is idle when no load is active.
- **Creep feels dishonest or dead** → The ~1%/s rate and 99% ceiling are tuning values; the bar must never reach the end before stop, and a slow page is the verification case for "still moving".
- **Progress publishes could defeat the new dedupe** → `loadProgress` is a compared key by design; five publishes per load are bounded and only occur while the user-visible bar moves.
- **File overlap with the in-flight `stabilize-omnibox-during-load` change** → Implement after it lands; re-read `main.ts` and `Shell.tsx` regions before editing (another session may share the worktree).
- **Later capsule chips overlap the wash** → `omnibox-chrome-affordances` (site chip leading, zoom chip trailing) is sequenced after this change; its interactive chips must paint above the non-interactive wash, and the permission badge stays above both. The wash's low alpha keeps the leading site chip legible regardless; re-check the capsule stack when that change lands.

## Migration Plan

No data migration. The contract field is additive and ignored by older renderers; rollback is reverting the change commit (CSS, tokens, two main-process checkpoint edits). The palette rename (`GlassHighlight` → `GlassTabRest`) is internal to the UI package.

## Open Questions

(none — veil alphas are tuning values, not decisions)
