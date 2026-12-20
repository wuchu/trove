# Design

## Context

See proposal.md - Why. The `win.on('closed')` handler ([main.ts:6010-6055](../../packages/desktop/src/main.ts)) is a single straight-line cleanup: capture stop → glass dispose → permission queues → capture view → `destroyHoverPreview()` → omnibox view/state → native strip → null `win`/`chromeView`/`backdropView` → `chatSidecar.destroy()` → `tabRuntime.clear()`. A throw anywhere before the tail leaks the destroyed `win` wrapper (later `win &&` guards then pass and keep throwing) and skips chat/tab teardown. The throwing primitive is `isViewAttached` (`win?.contentView.children.includes(view)`), which reads `contentView` on a destroyed BaseWindow. Several sibling helpers already do this right (`win.isDestroyed()` at lines 1011, 1599, 1621).

## Goals / Non-Goals

**Goals**
- Window close/quit with any overlay combination never produces an uncaught-exception dialog.
- Every teardown step runs exactly once and later steps run even if an earlier one throws.
- Module state is fully nulled by the end of `'closed'` so a reopened window builds on a clean slate.

**Non-Goals**
- No refactor of view composition or overlay layering.
- No change to `crash-resilience` behavior for genuine runtime exceptions (the global dialog stays for real bugs).
- No tab-close teardown changes (covered by existing "Close a page tab" scenarios).

## Decisions

**D1 — Fix the primitive: `isViewAttached` checks `win.isDestroyed()`.** Return `false` when `win` is null/destroyed or `view` is destroyed, rather than only adding try/catch at each call site. All six callers (`destroyHoverPreview`, `contentOverlays`, `attachContentBelowOverlays`, raise/overlay paths) inherit correctness. Alternative considered: null `win` at the top of `'closed'` — rejected because the handler still needs `win` to detach child views.

**D2 — Step-wise `safe(fn)` runner in `'closed'`.** Wrap each cleanup step in a helper that catches, logs via the crash-log sink, and continues. Chosen over one big try/catch (still aborts remaining steps) and over reordering to put risky steps last (fragile as steps are added later).

**D3 — Destroy-then-null order stays but the tail is unconditional.** `win = null`, `chromeView = null`, `tabRuntime.clear()`, `chatSidecar.destroy()` move into the guaranteed-to-run portion (D2 makes this structural rather than hoping nothing threw). `tabRuntime` entries are only released (`clear()`), never `close()`d, in the `'closed'` handler: the child views are already being torn down with the destroyed window and closing their webContents here races Chromium teardown (observed as main-thread `objc_autoreleasePoolPop` segfaults during dev).

**D4 — Release webContents with `close()` only when not already destroyed.** `destroyHoverPreview` currently calls `view.webContents.close()` inside a try/catch; keep the guard but add `isDestroyed()` short-circuit so normal teardown doesn't rely on exceptions.

## Risks / Tradeoffs

- [Swallowing teardown errors hides real bugs] → each swallowed error is logged to the crash log with the step name, so `errors-*.log` still shows them; the spec only removes user-visible dialogs, not records.
- [`tabRuntime.clear()` after partial failure could touch destroyed views] → clear iterates wrappers and guards each `webContents.isDestroyed()`.
- [Reopen-window flows depend on state `'closed'` previously skipped] → covered by a regression test that closes and reopens.

## Verification

Desktop tests run from repo root (`pnpm test`). The existing glass/layout test harness constructs real `BaseWindow`/`WebContentsView` objects, so an `isViewAttached`-after-close unit test and a handler-integration test are feasible without the full app.
