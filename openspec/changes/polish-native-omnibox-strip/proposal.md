# Proposal

## Why

Address-bar suggestions are now rendered by a native macOS list strip (an `NSView` hosted in a borderless AppKit child window) when the native addon is built, replacing the WebContents overlay as the primary presentation. Its interaction quality is still rough: hover never fires (the tracking area requires the key window, but the panel deliberately cannot become key, and the panel does not accept mouse-moved events), the panel appears/disappears with a snap and jumps when rows change, and clicks activate on mouse-down with no visual feedback.

## What Changes

- Pointer hover highlights the row under the cursor, independently of keyboard selection.
- The strip fades in/out and animates its height when the suggestion count changes; rapid updates during typing coalesce instead of starting a transition per keystroke.
- Rows show a pressed state on mouse-down and activate on mouse-up inside the same row; releasing outside cancels without activating.
- The native strip stays anchored to the address field when the main window is moved or resized; as an AppKit child window it follows window drags through the system, with no per-move synchronization in our code.
- The native strip stays the primary suggestion surface; the existing WebContents overlay remains the fallback when the addon is unavailable.
- No change to suggestion ranking, history, keyboard navigation, or navigation behavior.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `desktop-omnibox`: the suggestion surface requirement now covers the native strip (a child panel above the window) with defined hover, pressed, and transition behavior, while keeping the trusted overlay as the fallback and preserving every existing hide/reposition/stacking guarantee.

## Impact

- `packages/desktop/native/window-order/src/window_order.mm` — tracking-area options and mouse-moved acceptance, hover/pressed state, layer/window alpha and frame animations, activation moved to mouse-up.
- `packages/desktop/src/main.ts` — pass the current row set on every update and let the addon animate height changes; no IPC or contract changes.
- Verification is manual on macOS (real pointer hover/clicks) plus `build:native`, `tsc`, `eslint`, and the existing omnibox tests; no dependency or storage changes.
