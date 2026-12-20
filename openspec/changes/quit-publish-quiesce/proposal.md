# Proposal

## Why

Quitting the packaged app with Cmd+Q surfaces a crash dialog ("The database connection is not open") from `publishTabs → broadcastCopilot → ChatStore.snapshot` after `will-quit` has already closed the agent run store (production 0.1.15, errors-20261218.log). WebContents destroy/navigation events are dispatched asynchronously after the synchronous `will-quit` cleanup, so state publishers keep reading stores that are already closed. This also violates the pending `window-teardown-safety` promise that quitting never shows an uncaught-exception dialog.

## What Changes

- Introduce a quit-phase flag in the desktop main process that is set when storage teardown begins (`will-quit`), before any store is closed.
- Make the tab/copilot publish pipeline (`publishTabs`, `broadcastCopilot`, `publishState`, and the copilot broadcast paths reachable from WebContents events) no-ops while the flag is set, so late async events cannot touch closed databases.
- Release the copilot references (`chatStore = null`) before closing `agentRunStore` in `will-quit` as defense-in-depth, mirroring the existing null-out of `copilotManager`.
- Guard the same late-event window for `historyStore` (e.g. `recordHistoryVisit` on a delayed `did-navigate`) so it cannot query a closed database either.

## Capabilities

### New Capabilities

(None.)

### Modified Capabilities

- `desktop-browser-shell`: adds a requirement that application-state publishing is quiesced during quit, so asynchronous WebContents teardown events never reach closed storage and quitting never raises a crash dialog.

## Impact

- `packages/desktop/src/main.ts`: quit flag, `publishTabs`/`broadcastCopilot`/`publishState` guards, `will-quit` ordering (`chatStore = null` before `agentRunStore?.close()`), history-store guard.
- `packages/desktop/test/`: regression coverage for publish-after-quit being inert.
- No IPC contract, UI, storage schema, or spec-level behavior change for running (non-quitting) state.
