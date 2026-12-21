# Design

## Context

The suggestion surface is driven by `packages/desktop/src/browser/native-omnibox.ts` and the native addon `window_order.mm`. `BMROmniboxStripView` draws every row in `drawRect` and is hosted as the content view of `BMROmniboxPanel`, a borderless AppKit child window (`canBecomeKeyWindow = NO`) attached to the main window. The main process feeds rows through `omniboxSetRows`, positions with `omniboxSetFrame`, and receives the clicked row through an N-API thread-safe function. See the specs delta for the required behavior.

Constraints that shape this design:

- The strip must not take keyboard focus; keyboard ownership stays with the address field.
- `NSTrackingActiveInKeyWindow` can never be satisfied for a non-key child panel, and `NSWindow` ignores mouse-moved events unless `acceptsMouseMovedEvents` is enabled.
- Typing re-queries on roughly every keystroke, so row-count updates arrive in bursts.
- The addon may be missing (no native build); the WebContents overlay is the fallback.

## Goals / Non-Goals

**Goals:**

- Hover that tracks the real pointer, independent of keyboard selection.
- Fade and height transitions with coalescing, no flicker under rapid updates.
- Press/release activation with visible pressed feedback.

**Non-Goals:**

- Changing row content, ranking, keyboard handling, or navigation.
- Per-row slide-in/out motion; rows keep top-down order while the panel height animates.
- Touching the WebContents overlay fallback beyond keeping it working.

## Decisions

### 1. Hover tracking on an in-window subview

Switch the tracking area to `NSTrackingActiveAlways | NSTrackingMouseMoved | NSTrackingMouseEnteredAndExited | NSTrackingInVisibleRect` and set `window.acceptsMouseMovedEvents = YES` at creation. Keep `hoverIndex` in the view and redraw on change; clear it on `mouseExited`.

*Alternative considered:* making the panel key so `ActiveInKeyWindow` matches. Rejected: it would steal keyboard focus from the address field.

### 2. Press/release state machine

Keep `pressedIndex` in the view. `mouseDown` sets it and redraws, and does not activate. `mouseUp` checks the released row: if it matches `pressedIndex`, it fires the callback; otherwise it only clears the state. `mouseExited` clears hover but not the pressed state, so dragging out and back within the same press still cancels or activates predictably. Draw order per row: selected (keyboard) < hover < pressed, with pressed using the strongest alpha.

*Alternative considered:* activating on mouse-down (current behavior). Rejected: no feedback and no cancel path.

### 3. Fade via window alpha, height via frame animation

`omniboxShow`: set `panel.alphaValue = 0`, order front, then animate `alphaValue` to 1 over ~0.12s. `omniboxHide`: animate to 0 over ~0.10s and call `orderOut` in the completion handler. A monotonically increasing generation token guards both directions so a show during fade-out cancels the pending `orderOut` and fades back in.

`omniboxSetFrame`: compute the target frame; if the panel is visible and the previous frame animation finished more than ~80ms ago, animate `animator.setFrame` over ~0.16s with ease-in-out; otherwise set the frame without animation. This coalesces typing bursts into a settled height while still animating deliberate changes.

*Alternative considered:* per-row height animation. Rejected: more state for little visual gain; the panel height transition already conveys growth/shrink.

### 4. Follow the window through AppKit, not through our own code

The strip lives in a borderless child window attached with `addChildWindow:ordered:`. AppKit moves child windows with the parent during interactive drags, so the strip follows natively; we deliberately do not reposition on `moved` events. The frame is recomputed only when the address rectangle changes (show, resize, row-count change), and the addon skips the update when the target frame is unchanged.

An earlier iteration recomputed the frame on every `moved` event with animations, which fought the native child-window motion and produced visible follow lag. Removing the per-move code restored smooth following.

*Alternative considered:* hosting the strip as a subview of the window content view. Rejected after field testing: pointer interaction was unreliable in that configuration.

### 5. Activation stays in the addon; main process unchanged in shape

The callback signature and IPC contract do not change. The only main-process change is that `omniboxSetRows`/`omniboxSetFrame` may arrive in bursts; the addon owns coalescing. Hide is triggered by the existing session-end path, which now fades instead of snapping.

## Risks / Trade-offs

- **Pressed state lost if the session ends mid-press** → Session-end hides the panel with a fade; the pressed state is reset on hide.
- **Fade-out hiding content the user still sees** → Keep the rows until the fade completes; do not clear them in `omniboxHide`.
- **Rapid typing produces height oscillation** → The 80ms settle window snaps instead of animating during bursts; only the final height animates.
- **Child-window fade vs window shadow** → The strip fades its own layer opacity; the panel keeps a window shadow that ends when the window is ordered out. Verify visually during fade-out.
- **Hover regression if tracking options are wrong** → Manual verification with a real pointer before closing the change.

## Migration Plan

Rebuild the native addon (`pnpm --filter desktop build:native`) and `tsc`; `pnpm dev` rebuilds both on start. Rollback is reverting the addon and main changes; no persisted state.

## Open Questions

(none)

## Decision (2026-12-20): BMROmniboxPanel release discipline

NSZombieEnabled repro pinned the Cmd+Q SIGSEGV (`objc_release` during pool pop on
CrBrowserMain) to `-[BMROmniboxPanel release]` on a deallocated instance: the panel
NSWindow is over-released during quit teardown.

Contributing factors in `window_order.mm` `OmniboxDestroy`:

- `BMROmniboxPanel` is created programmatically, so `isReleasedWhenClosed` defaults
  to YES; `[panel close]` performs an extra AppKit-side release that stacks with the
  ARC `strong` ownership from `view.panel`.
- Quit order is host-window close first, then `omniboxDestroy` (main.ts `closed`
  teardown), so AppKit may already have released/closed the panel by then; a second
  `close` double-releases it.

Fix (within this change's scope):

- Set `panel.releasedWhenClosed = NO` right after creation; keep ARC as sole owner.
- In `OmniboxDestroy`, do not call `[panel close]`; use `removeChildWindow:` +
  `orderOut:` + `view.panel = nil` and let ARC deallocate.
- Make `omniboxDestroy` idempotent (double-destroy must be a no-op).

Verification: relaunch dev with `NSZombieEnabled=YES`, quit via Cmd+Q — the zombie
message must be gone; then plain `pnpm dev`, 3/3 clean exits with no new
DiagnosticReports entries.
