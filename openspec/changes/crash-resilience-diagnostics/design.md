# Design

## Context

See `proposal.md` for motivation. Exploration facts on current `main` (42908ed):

- No `uncaughtException` / `unhandledRejection` registration anywhere. Only SIGINT/SIGTERM shutdown hooks exist (`packages/app/src/index.ts:212`, `packages/vfs/src/index.ts:80`).
- `BackendManager` (`packages/desktop/src/backend/backend-process.ts`) already implements bounded auto-restart (max 3, backoff 1s→8s cap), 5s health polling, state broadcast via `EVENTS.backendState`, and pipes/redacts backend stdout/stderr into the main console. Backend stdout/stderr never reaches a file.
- The state broadcast is consumed only by `SettingsPage.tsx` (text status + manual restart button); `Shell.tsx` reads just `profile` from it. Reaching the restart limit is silent to the user.
- Renderer crash coverage: tab content has `render-process-gone → recoverTab` (`main.ts:2562`); the chrome view and main window have no crash handlers; no app-level `child-process-gone`.
- Diagnostics tab (`SettingsPage.tsx:682+`) shows only a VFS WebSocket badge + reconnect. There is no log persistence (`userData` holds only json/db files) and no export path. A redaction toolkit already exists at `packages/desktop/src/diagnostics/redact.ts`.
- ESLint uses `js.configs.recommended`, whose `no-empty` already rejects new truly-empty catch blocks (comment-only blocks pass). The repo currently has 0 empty and 66 comment-only catches — the issue's "158 empty catch" figure is stale.

## Goals / Non-Goals

**Goals:**
- Every process (main, backend utilityProcess, standalone app/vfs entries) ends unexpected exceptions in a recorded, actionable outcome.
- Crash/error history survives process death and can be handed to a developer in one clipboard copy.
- Backend crash/restart state is visible without opening settings.

**Non-Goals:**
- No renderer (web page) error capture or sourcemap tooling.
- No remote telemetry/crash reporting — everything stays local.
- No rewrite of the 66 existing comment-only silent catches; policy only prevents regressions.
- No change to BackendManager restart budget/backoff semantics.

## Decisions

### D1. Keep-alive with a fuse for the main process
`unhandledRejection` → log + non-modal notification, process continues. `uncaughtException` → log + error dialog, continue, EXCEPT a fuse: 3 uncaught exceptions from distinct sources within 60s → persist browser session + window state (existing `saveBrowserSessionNow()` / window-state writers) → graceful `app.quit()`.
Alternative: quit on any `uncaughtException` (Node docs default advice) — rejected for an interactive app holding user media state; the fuse bounds the corrupted-state window. Startup-phase exceptions (before `app.whenReady()` resolves) keep the conventional fail-fast exit after logging.

### D2. Single log writer in the main process
New module `packages/desktop/src/diagnostics/crash-log.ts` appends JSONL records (`ts`, `level`, `process`, `profile`, `version`, `message`, `stack?`) to `<userData>/logs/errors-YYYYMMDD.log`, rotating at 5 MB and keeping 4 files. Backend and renderer crash lines funnel through main:
- Backend: `BackendManager.log()` already receives piped stdout/stderr — persist redacted lines there (level `err` for the `err` stream). The backend's own crash record is emitted as one JSON line on stderr (marker `TROVE_CRASH`), picked up and stored by main.
- Standalone `app`/`vfs` entries: register handlers that print the same JSON line to stderr and exit non-zero (no file I/O there — keeps `vfs`/`app` free of Electron and profile-log path coupling; the desktop host is the durable sink).
Alternative: each process writing its own files — rejected for cross-process rotation complexity.

All persisted text passes through `redactText`/`redactEvent` (`diagnostics/redact.ts`), reused, not duplicated.

### D3. Crash dialog content and dedup
`dialog.showMessageBox` (warning, non-blocking): one-line error summary, first stack frames, log path, and a "Copy Details" button (`clipboard.writeText`). Deduped by error signature with a 60s window to avoid dialog storms during rejection floods.

### D4. Shell-level backend notice reuses the existing broadcast
`Shell.tsx` already subscribes to `api.onBackendState`. Add an inline `Alert` banner when status is `restarting` / `unavailable` / `terminal-ish` errors, showing `restarts` count and a "Restart now" action calling the existing `api.backendRestart()`. No new IPC channel for this.

### D5. Two new IPC methods for the diagnostics panel
Extend `ipc/contract.ts`, `main.ts` handlers, `preload.ts`, and `ui/src/bridge/types.ts`:
- `diagnosticsGetReport()` → `{ appVersion, electron, node, chromium, profile, dataHomePath, workspacePath, backend, recentErrors[] }` (recentErrors = tail of the crash log, last 50 records, redacted).
- `diagnosticsOpenLogs()` → `shell.openPath(logDir)`.
Clipboard copy is done in the renderer from the report object (`navigator.clipboard`), so no separate copy IPC. Panel fields and buttons per the modified `Diagnostics` requirement; all strings go through `packages/i18n` (parity check in CI).

### D6. Chrome view crash recovery
Wire `chromeView.webContents.on('render-process-gone')` → log + `reload()` (session/preferences live on disk, reload is safe); `win.on('unresponsive')` → log only. Tab path keeps `recoverTab` and gains crash-log recording.

### D7. Empty-catch policy is lint-default, not a custom rule
Add a lint fixture test asserting `catch {}` fails and `catch { /* reason */ }` passes, plus keep `pnpm lint` in CI. Rationale: `js.configs.recommended`'s `no-empty` already provides exactly the issue's recommended behavior (comments allowed); a custom "must logger.debug" rule would churn 66 existing sites for marginal value.

## Risks / Trade-offs

- Continuing after `uncaughtException` can leave inconsistent state → fuse + session persistence + visible dialog so users restart deliberately.
- `logs/` growth → 5 MB × 4 rotation caps disk; records are error-only, not verbose logs.
- Redaction regex may miss novel credential formats → redaction applied at the single write choke point (D2) makes it auditable in one place; fixture tests cover cookie/token/header shapes.
- Dialog from an exception handler can itself throw → wrap dialog in try/catch falling back to log-only.
- Standalone (non-desktop) runs keep logs only on console — accepted: they are dev workflows with a terminal attached.

## Migration Plan

Additive: new files, new IPC channels, new UI sections; no schema or data migration. Rollback = revert the commit; nothing persists state the app needs to read back.
