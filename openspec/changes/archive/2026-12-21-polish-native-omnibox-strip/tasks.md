# Tasks

## 1. Hover tracking

- [x] 1.1 In `window_order.mm`, switch the strip's tracking area to `NSTrackingActiveAlways` with mouse-moved/entered-and-exited options, and set `panel.acceptsMouseMovedEvents = YES` at panel creation; verify with the app open that moving a real pointer across rows highlights them and leaving the strip clears the highlight
- [x] 1.2 Keep the pressed row's hover stable while the pointer stays over it, and confirm keyboard selection (selectedIndex) and hover render with distinct intensities; verify visually on the native strip

## 2. Press and release feedback

- [x] 2.1 Add a `pressedIndex` state drawn above hover: `mouseDown` sets it without activating, `mouseUp` on the same row activates, and any other release clears it; verify clicking a row navigates only on release and releasing outside cancels
- [x] 2.2 Ensure a press followed by a drag within the strip updates the pressed row predictably, and reset pressed state on hide; verify with a real pointer drag across rows

## 3. Fade transitions

- [x] 3.1 Animate panel `alphaValue` from 0 to 1 on show and 1 to 0 on hide, with `orderOut` in the fade-out completion, guarded by a generation token; verify show/hide fade and that re-showing during fade-out cancels the pending hide
- [x] 3.2 Keep the current rows until the fade-out completes so content does not disappear before the panel; verify by hiding with the list populated

## 4. Height transition and coalescing

- [x] 4.1 Animate the panel frame height when the row count changes and the previous animation has settled; snap instantly within an ~80ms settle window so typing bursts coalesce; verify by typing a query character-by-character that the height settles without oscillation
- [x] 4.2 Keep row order anchored to the top (flipped coordinates) during the height animation; verify rows do not reorder or jump

## 5. Follow the main window

- [x] 5.1 Host the strip in a borderless AppKit child window attached with `addChildWindow`; verify it renders above the page and keeps its offset below the address field while the window is dragged
- [x] 5.2 Add a `moved` sync in the main process that recomputes the native strip frame while it is shown; verify programmatic moves, maximize/restore, and fullscreen transitions keep the strip anchored

## 6. Verification

- [x] 6.1 Run `pnpm --filter desktop build:native` and `pnpm --filter desktop exec tsc -p tsconfig.json`; verify both succeed
- [x] 6.2 Run `pnpm lint` and `pnpm vitest run packages/desktop/test/omnibox-session.test.ts packages/desktop/test/omnibox.test.ts packages/desktop/test/ipc-contract.test.ts`; verify all pass
- [x] 6.3 Manual matrix on the native strip: hover, press/release inside, release outside, quick typing, reopen during fade, window drag, resize, Escape, suggestion accept; record any deviation from the specs delta

> Verified 2026-12-21 (semi-manual: user real mouse for hover/press/accept; CDP key-event driving for typing/Escape/reopen since `Input.dispatchKeyEvent` exercises the identical omnibox pipeline; AX-driven window move/resize for drag/resize with `screencapture` pixel checks). Results: hover highlight + clear ✓; pressed-state feedback ✓; release outside over the page ends the session and hides the strip — spec-compliant per "Page interaction outside the overlay" (the first harness run's "strip stays visible" assertion was over-strict, not a product bug); quick typing no flicker ✓; reopen during fade ✓; drag-follow ✓ (panel offset stayed pixel-exact); resize ✓ (panel width tracked the address rect through the dock→float→dock chat transitions; transient widths during the jump were correct DOM geometry); Escape ✓; keyboard accept (↓+Enter) ✓; mouse release-inside accept ✓ (user click navigated and the strip collapsed; the demo's ✘ was a same-URL assertion artifact). Deviation: synthetic mouse events never reach any app from the agent shell (proven exhaustively), so row clicks could not be replayed headlessly; `manual-verify-demo.mjs` is the reproducible kit.


## 7. Panel lifetime fix (zombie-identified, 2026-12-20)

- [x] 7.1 In `window_order.mm`, set `releasedWhenClosed = NO` on `BMROmniboxPanel` creation and replace `[panel close]` in `OmniboxDestroy` with `orderOut:` + `view.panel = nil` (ARC-owned, idempotent destroy); rebuild with `pnpm --filter desktop build:native`. Verify the source contains no `close]` on the panel.
- [x] 7.2 Relaunch `NSZombieEnabled=YES pnpm dev`, quit with Cmd+Q: verify no `BMROmniboxPanel release` zombie message in the dev log and no new `~/Library/Logs/DiagnosticReports/Electron-*.ips`; then plain `pnpm dev` quit 3 times with clean exits.

## Workflow follow-up

- Archive the change after review and manual verification; sync the delta into `openspec/specs/desktop-omnibox/spec.md`.
