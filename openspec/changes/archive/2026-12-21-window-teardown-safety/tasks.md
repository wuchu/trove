# Tasks

## 1. Destroy-safe attachment primitive (D1, D4)

- [x] 1.1 `isViewAttached` returns false when `win` is null/destroyed or the view is destroyed, without touching `contentView`
- [x] 1.2 Audit the six `isViewAttached` call sites (`destroyHoverPreview`, `contentOverlays`, `attachContentBelowOverlays`, omnibox/capture/bubble raise paths) for any other direct `win.` access lacking an `isDestroyed()` guard and add guards
- [x] 1.3 `destroyHoverPreview` short-circuits `webContents.close()` on already-destroyed contents

## 2. Step-wise closed handler (D2, D3)

- [x] 2.1 Introduce a local `safe(stepName, fn)` runner that logs swallowed errors to the crash-log sink with the step name
- [x] 2.2 Wrap every cleanup step in `win.on('closed')` with `safe()` in current order
- [x] 2.3 Ensure the tail (`win`/`chromeView`/`backdropView` nulls, `chatSidecar.destroy`, `tabRuntime.clear`, omnibox/native-strip state) always runs; `tabRuntime` is map-cleared only (no `webContents.close()` during `'closed'`, which races Chromium teardown)

## 3. Verification

- [x] 3.1 Desktop Vitest (repo root `pnpm test`): `isViewAttached` after window destroy returns false and does not throw; hover-preview attached then window closed runs the full teardown without uncaught errors and nulls module state
- [x] 3.2 Regression test: simulate a throwing mid-handler step and assert subsequent steps still execute (omnibox state released)
- [x] 3.3 Live check in `pnpm dev`: open a link with hover preview visible, close the window, and confirm a clean exit — no error dialog; `errors-*.log` shows at most step-labeled entries, no `Object has been destroyed` (the app's `window-all-closed` handler always quits, so "reopen" is a relaunch, not an in-app path)
- [x] 3.4 `pnpm lint` and `pnpm format:check` pass
