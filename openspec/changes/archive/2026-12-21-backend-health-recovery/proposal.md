# Proposal

## Why

On 2026-12-17 the production app (0.1.12) entered an unrecoverable "backend unavailable" state after a transient media-volume unmount made the `/health` poll fail once. Investigation (`packages/desktop/src/backend/backend-process.ts`) showed two defects: (1) a failed health check marks the state `unavailable` but never schedules a restart and never re-evaluates, so the banner is permanently stuck at "自动重启：0/3" even after the backend is verifiably healthy again; (2) manual restart is unsafe against this state — `restart()` nulls `this.child` before killing it and spawns the new backend without confirming the old listener exited, which produced an orphaned child still holding ports 18765/18766 and a new backend hung at startup with no listener, leaving the shell banner disconnected with no recovery path short of force-quitting the app.

## What Changes

- Health polling failure becomes a supervised crash path: a failed `/health` check transitions to `restarting` via the existing bounded restart budget (max 3) instead of a dead-end `unavailable`.
- Add health-based recovery: while the backend child is alive, a subsequent successful `/health` poll restores the state to `running` (mirrors the existing WS-connected path), so transient blips self-heal without restart.
- Hard restart semantics: `restart()` (manual and automatic) must terminate the tracked child and wait for its exit (with a bounded timeout) before spawning a replacement; if a stale listener still holds the backend ports after the tracked child is gone, the manager must report an actionable error instead of spawning a port-starved zombie.
- Manual restart click always produces a visible state change (restarting → running, or an error description), and the shell notice clears automatically on recovery.

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `desktop-app-runtime`: "Embedded backend lifecycle" gains health-check failure handling (bounded restart, auto-recovery on healthy re-check) and a strengthened manual/automatic restart requirement that must not orphan listeners or hang on a port-conflicted child.

## Impact

- `packages/desktop/src/backend/backend-process.ts` — health poller, `restart()`, `scheduleRestart()`, state machine.
- `packages/desktop/src/backend/backend-client.ts` — possibly reuse for exit/port probing.
- `packages/ui/src/shell/BackendNotice.tsx` / `Shell.tsx` — banner state consumption (expected behavior-compatible).
- Tests: `packages/desktop/test/` backend lifecycle coverage (Vitest, repo-root runner).
- No storage, IPC contract, or backend (packages/app/vfs) changes.
