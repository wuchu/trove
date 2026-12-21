# Design

## Context

See proposal.md - Why. The quit sequence in `packages/desktop/src/main.ts`:

- `before-quit` (main.ts:6714) calls `preventDefault()`, sets `quitting = true`, and stops capture + backend asynchronously. During this window the app is still live and state publishing must keep working (session save, tab events).
- `will-quit` (main.ts:6674) then runs synchronously and closes storage: `historyStore.close()` + null-out, `agentRunStore.close()`. But `chatStore` (main.ts:634) is never nulled, and tab `WebContents` event handlers (`wireContentEvents`, main.ts:3652+) keep firing asynchronously after `will-quit`, reaching `publishTabs` → `broadcastCopilot` → `ChatStore.snapshot` → closed SQLite handle.
- `recordHistoryVisit` (main.ts:2406) is already safe by precedent: `historyStore` is nulled immediately after close in the same synchronous block. The chat path lacks that pattern.
- `broadcastToUi` (main.ts:1018) sends on `chromeView?.webContents` without an `isDestroyed()` check, a sibling latent late-event crash.

## Goals / Non-Goals

**Goals:**
- No storage query or renderer publish after quit-time teardown starts; Cmd+Q never shows a crash dialog.
- Keep publishing fully live during the async `before-quit` stop phase (user-visible window is still up).
- Cheap, centralized choke points rather than per-listener guards.

**Non-Goals:**
- No changes to AgentRunStore/HistoryStore internals (no "return null when closed" fallbacks — silently dropping writes is worse than a loud failure during development).
- No rework of the `before-quit` async stop flow or the `window-teardown-safety` cleanup order.
- No IPC contract or UI changes.

## Decisions

**D1: A module-level `publishQuiesced` flag set at the top of `will-quit`, not reusing `quitting`.**
`quitting` marks "shutdown requested" (before-quit) and is consumed by `before-quit` only; quiescing on it would silence publishes while the window is still visible and closing captures still report status. A separate flag set as the first statement of the `will-quit` handler encodes "storage teardown started". Alternative considered: set the flag in the window `closed` handler — rejected because `will-quit` is the point where stores actually close, and ordering must be flag-before-close within one synchronous block.

**D2: Guard the four publisher choke points, not each listener.**
Early-return in `publishTabs` (main.ts:901), `publishState` (main.ts:832), `broadcastCopilot` (main.ts:1396), and `broadcastToUi` (main.ts:1018, additionally skip when `chromeView.webContents.isDestroyed()`). All WebContents-driven publish paths funnel through these; adding guards per event listener in `wireContentEvents` (≈10 sites) was rejected as scatter-prone. `publishState` mutates module `state` before sending — skipping entirely after quit is correct since nothing consumes `state` anymore (session save uses `saveBrowserSessionNow`, already run in `will-quit`).

**D3: Null `chatStore` before closing `agentRunStore` in `will-quit`.**
Mirrors the existing `historyStore`/`copilotManager` null-out pattern and makes the D2 guards redundant rather than load-bearing (defense-in-depth). Alternative considered: rely only on the flag — rejected because a future `chatStore` caller could bypass the publishers.

**D4: Do not touch `AgentRunStore.close()` semantics.**
Keeping the store loud-on-closed preserves the project's `no-empty`/fail-loud culture and would surface any future non-quiesced caller in logs instead of silently no-oping reads.

## Risks / Trade-offs

- [A legitimate post-quit caller gets silently dropped] → The set of post-`will-quit` work is by definition "app is exiting"; behavior loss is unobservable. Keep the guards narrow (only the publisher functions).
- [`publishQuiesced` read before `will-quit` writes it in a reordered future teardown] → Flag assignment is the first statement in `will-quit`; tests assert ordering by exercising `will-quit` with fake stores.
- [Crash dialog on quit persists via another channel (e.g. tray/`close` handlers)] → Manual quit smoke test on the packaged app remains the acceptance check.

## Migration Plan

Single release train, no data migration. Rollback = revert the commit; behavior degrades only to the current race.
