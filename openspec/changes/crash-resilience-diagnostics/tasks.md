# Tasks

## 1. Crash log sink (desktop main)

- [ ] 1.1 Create `packages/desktop/src/diagnostics/crash-log.ts`: JSONL append to `<userData>/logs/errors-YYYYMMDD.log` with fields `ts, level, process, profile, version, message, stack?`, redacting every string via `redactText`. Verify: unit test writes records containing a `Set-Cookie` header and a token query URL, then asserts the file lines parse as JSON with `[redacted]` values.
- [ ] 1.2 Add size rotation (5 MB cap, 4 files kept, oldest deleted) to the sink. Verify: unit test with an injected size cap rotates `errors-*.log.1..3` and removes the excess file.
- [ ] 1.3 Expose an exported tail reader (`readRecentErrors(limit)`) used by diagnostics later. Verify: unit test with a fixture log returns the last N parsed records in newest-first order.
- [ ] 1.4 Document the log location and format in `ARCHITECTURE.md` (or a short section under `packages/desktop` docs) noting profile isolation and rotation caps. Verify: doc section exists and matches the constants in code.

## 2. Main process crash guard

- [ ] 2.1 Register `process.on('uncaughtException')` / `process.on('unhandledRejection')` early in `packages/desktop/src/main.ts` (before `app.whenReady()` work) routing to the crash-log sink; startup-phase failures keep fail-fast exit after logging. Verify: unit test for the guard module (handler injection) asserts a runtime rejection logs a record and does not call quit, while a pre-ready exception schedules exit.
- [ ] 2.2 Implement the fuse: 3 uncaught exceptions from distinct sources within 60s → `saveBrowserSessionNow()` + window-state save + graceful `app.quit()`. Verify: unit test with fake timers triggers 3 distinct and 2 distinct exceptions, asserting quit only in the first case.
- [ ] 2.3 Show a deduped error dialog (summary, first stack frames, log path, "Copy Details" via clipboard) on uncaught exceptions; wrap dialog itself in try/catch falling back to log-only. Verify: unit test asserts same-signature errors within the dedup window produce one dialog call; manual: trigger `queueMicrotask(() => { throw new Error('x') })` from dev console and observe dialog + log line.
- [ ] 2.4 Add i18n keys for the crash dialog strings in `packages/i18n` (all locales). Verify: `pnpm i18n:check` passes.

## 3. Backend and standalone crash reporting

- [ ] 3.1 In `packages/app/src/index.ts` and `packages/vfs/src/index.ts`, register `uncaughtException` / `unhandledRejection` handlers that print one JSON crash line to stderr (marked `TROVE_CRASH`, including version + profile) and exit non-zero. Verify: `BMR_PROFILE=test pnpm --filter app exec node -e ...`-style unit test (or spawned-process test) asserts the marker line and exit code 1.
- [ ] 3.2 In `BackendManager.log()` (`packages/desktop/src/backend/backend-process.ts`), persist piped backend lines through the crash-log sink (stderr → `err` level; `TROVE_CRASH` lines parsed into a structured record). Verify: unit test feeds a fake stderr chunk and asserts a redacted JSONL record with `process: "backend"` is written.
- [ ] 3.3 Update the backend-side comment/docs so the `TROVE_CRASH` line contract between backend and desktop is described where redact/crash-log docs live. Verify: doc mentions marker, fields, and that persistence is main-process-owned.

## 4. Shell-visible backend crash notice

- [ ] 4.1 Consume `api.onBackendState` in `packages/ui/src/shell/Shell.tsx`: render an inline Alert when status is `restarting` or `unavailable`, including restart count and error, with a "Restart now" action calling `api.backendRestart()`. Verify: manual `pnpm dev:desktop:ui` — kill the backend PID and see the banner appear with `1/3`, then use the button to restart.
- [ ] 4.2 Add i18n keys for the banner strings (all locales). Verify: `pnpm i18n:check` passes.
- [ ] 4.3 Add a component/unit test or snapshot covering banner visibility per backend status transition. Verify: `pnpm test` passes with the new case.

## 5. Diagnostics IPC and panel

- [ ] 5.1 Add `diagnosticsGetReport` / `diagnosticsOpenLogs` channels to `packages/desktop/src/ipc/contract.ts`, handlers in `main.ts` (report = versions, profile, paths, backend state, `readRecentErrors(50)`; open = `shell.openPath(logDir)`), and preload/bridge typings in `packages/desktop/src/preload.ts` + `packages/ui/src/bridge/types.ts`. Verify: `pnpm --filter desktop build` and `pnpm --filter ui build` typecheck; contract test lists both channels.
- [ ] 5.2 Rebuild the settings diagnostics tab: environment card (app/Electron/Node/Chromium versions, profile, data home + workspace paths), backend card (status, restarts, last error), recent errors list (newest-first), "Copy diagnostics" and "Open log directory" buttons. Verify: manual — panel shows all fields on a development profile; copy payload inspected contains no cookie/token substrings.
- [ ] 5.3 Add a unit test asserting the copied report text is redacted and stable-shaped (mock report fixture → golden string fields present). Verify: `pnpm test` passes.
- [ ] 5.4 Add i18n keys for all new panel strings and update the settings docs/help text if present. Verify: `pnpm i18n:check` passes; strings render in both supported locales in the app.

## 6. Renderer surface crash recovery

- [ ] 6.1 Wire `chromeView.webContents.on('render-process-gone')` → crash-log record + `reload()`; `win.on('unresponsive')` → crash-log record only. Verify: unit test with a fake webContents emitter asserts a record is written and reload called for non-clean reasons, skipped for `clean-exit`.
- [ ] 6.2 Record tab `recoverTab` events into the crash log (reason, tab id). Verify: manual with `electron.BrowserWindow` devtools or a test harness killing a tab renderer — banner-free recovery still happens and a log line appears.
- [ ] 6.3 Note the new crash-recovery surfaces in the `desktop-app-runtime`/architecture docs touched by this change (one paragraph). Verify: doc exists; `pnpm lint` and `pnpm test` still pass.

## 7. Silent-catch policy guard

- [ ] 7.1 Add a lint fixture test asserting `js.configs.recommended`'s `no-empty` flags a new `catch {}` (and passes comment-only catch) under the repo's `eslint.config.mjs`. Verify: fixture run via ESLint API fails on empty, passes on commented; `pnpm lint` green on the tree.
- [ ] 7.2 Document the policy (IPC/RPC error paths should log or carry an explanatory comment; empty catch is a lint error) next to the eslint config or in `AGENTS.md` coding style. Verify: doc line exists and matches behavior.

## 8. Integration check

- [ ] 8.1 Full local verification: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm test`, `pnpm build`, then run the desktop app on the development profile and exercise: backend kill → banner → restart; injected main-process rejection → dialog + JSONL record; diagnostics copy → redacted clipboard. Verify: all commands green + manual steps recorded in the PR description; `openspec validate crash-resilience-diagnostics --strict` passes.
