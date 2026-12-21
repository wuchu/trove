# Design

## Context

`BackendProcessManager` (`packages/desktop/src/backend/backend-process.ts`) supervises the utility-process backend with three signals: process exit (`handleExit` → `scheduleRestart`), WebSocket client state (`handleClientState` → `connected` restores `running`), and a 5s HTTP `/health` poll. Today the poll only degrades: on `!health.ok` while `status === 'running'` it sets `unavailable` and stops — no restart is scheduled, and because the guard requires `running`, a recovered backend never flips the state back. `restart()` nulls `this.child` before `kill()` and spawns after a fixed 300ms delay without confirming the old process exited; if the kill races or the reference was already lost, the new child cannot bind 18765/18766 and hangs with no listener, and `scheduleRestart` (re-armed by the late `exit` event of the still-tracked old child) can double-spawn. The 2026-12-17 production incident is the reference scenario: volume blip → one failed poll → permanently stuck banner at "0/3", manual restart spawning a port-starved zombie.

Constraints: ports are fixed per profile (prod 18765/18766, dev 18776); the shell notice (`BackendNotice.tsx`) is purely state-driven; tests run from repo root via Vitest (`packages/desktop/test/`).

## Goals / Non-Goals

**Goals**
- Make health degradation a supervised path: bounded restart budget is consumed and visible, and recovery is automatic.
- Make restart idempotent and orphan-free: at most one backend can hold the ports; every restart attempt ends in `running`, a counted retry, or an actionable error.
- Keep the IPC contract and UI components unchanged in shape (only state values become truthful).

**Non-Goals**
- No per-subsystem health detail (media-root-mounted vs process-dead distinction stays in diagnostics, not the banner).
- No change to the backend itself (`packages/app`, `packages/vfs`) or to `/health` semantics.
- No auto-remount of external volumes or retrying the media root at runtime.

## Decisions

**D1 — Two-failure debounce before degrade.** A single failed poll during volume/network blips is exactly what misled us; consecutive failures (2, i.e. ~10s) before transitioning `running → restarting` via `scheduleRestart()`. Chosen over immediate degrade (too twitchy, spams restarts) and over adaptive ping backoff (extra state, little benefit at 5s cadence).

**D2 — Health poll keeps running in degraded states as the recovery signal.** Lift the `status === 'running'` guard: in `restarting`/`unavailable` with a live `this.child`, a successful poll plus WS reconnect restores `running` through the existing `handleClientState('connected')` path; when restart budget is exhausted (`terminal`), a successful poll still surfaces a distinct "backend responsive, awaiting manual restart" state so the manual button is meaningful. Chosen over a separate recovery timer — one poller, one truth.

**D3 — `restart()` = kill, await exit, then spawn.** Replace the fixed 300ms with awaiting the child's `exit` event bounded by ~3s (same pattern as `stop()`), then SIGKILL fallback semantics are whatever `utilityProcess.kill()` guarantees; after exit, verify the ports are free by a best-effort connect to `httpBaseUrl/health` with a short timeout: if something still answers (orphan), set `unavailable` with error `stale backend listener on port <n>` and do NOT spawn. Chosen over port scanning via `lsof` (platform-specific) and over letting EADDRINUSE surface from the child (silent-hang proven failure).

**D4 — Serialize restarts with an in-flight flag.** `restart()` and the `scheduleRestart` timer both funnel through one guarded `_spawnReplacement()`; a second click while in-flight is a no-op that still returns current state. This removes the double-spawn race seen in the incident (handleExit re-arming `scheduleRestart` while `restart()` already spawned).

**D5 — Track the child until it is proven dead.** `this.child` is nulled only in the `exit` handler, never before `kill()`; `restart()` captures the local child reference and waits on that specific process. Prevents losing the reference (the incident's orphan) while a live process exists.

## Risks / Tradeoffs

- [Debounce delays genuine crash response by ~5s] → crash-exit path (`handleExit`) still restarts immediately; debounce only covers the no-exit health blip.
- [Port probe false-negative: a healthy backend slow to answer /health looks orphaned] → probe only runs after confirmed child exit; failure to connect = assume free (spawn anyway), only a *successful* answer from a non-tracked process blocks.
- [Terminal-state recovery poll never stops] → poll interval stays 5s, cost is one loopback request; acceptable versus a stuck banner.
- [Manual restart during shutdown races `stop()`] → `stopped` flag checked after each await point; spawn suppressed if set.

## Migration Plan

No data or config migration. Ships entirely inside `packages/desktop`; behavior change is only in the degraded-state machine. Rollback = revert commits; no persisted state format changes.

## Open Questions

- Whether the exhausted-budget "awaiting manual restart" sub-state deserves its own `BackendState.status` value or can ride `unavailable` + a distinct error string (task-level decision; tests pin observable fields either way).
