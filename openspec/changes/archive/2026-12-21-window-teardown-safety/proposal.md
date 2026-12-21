# Proposal

## Why

Closing the main window while a hover-preview overlay exists crashes the `'closed'` teardown chain in production 0.1.12: `destroyHoverPreview()` calls `isViewAttached()` ([main.ts:2821](../../packages/desktop/src/main.ts)), which reads `win.contentView` on a BaseWindow whose native object is already destroyed — `win &&` is not a sufficient guard because the JS wrapper stays truthy until `win = null` at the end of the same handler ([main.ts:6049](../../packages/desktop/src/main.ts)). The resulting `TypeError: Object has been destroyed` is only caught by the global `uncaughtException` fallback (which surfaces an error dialog), and the throw aborts every cleanup step after the failure point: omnibox view close, omnibox state reset, native strip disposal, and anything later in the handler leak per window close.

## What Changes

- All helpers that touch `win` or its `contentView` during teardown use `isDestroyed()` checks instead of truthiness (`isViewAttached` and the `'closed'` handler call sites).
- The `'closed'` handler isolates each cleanup step so one failure cannot skip the rest (ordered teardown that always completes: capture stop, glass dispose, permission queues, tab views, hover preview, omnibox, then nulling `win`).
- No user-facing UI changes; the visible effect is that window close/quit no longer raises error dialogs or leaks overlay state.

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `desktop-browser-shell`: new requirement "Window teardown completes despite destroyed views" — closing the window with overlays attached SHALL complete all view/state cleanup and SHALL NOT surface an uncaught exception dialog.

## Impact

- `packages/desktop/src/main.ts` — `isViewAttached`, `destroyHoverPreview`, `contentOverlays`, `attachContentBelowOverlays`, overlay raise paths, and the `win.on('closed')` handler.
- `packages/desktop/test/` — teardown coverage via the existing BaseWindow/glass test harness.
- No IPC, backend, storage, or UI package changes.
