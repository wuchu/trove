# Tasks

Design open question resolved for implementation: the exhausted-budget "awaiting manual restart" condition rides `status: 'unavailable'` with a distinct `error` string (no new `BackendState.status` value), keeping `BackendNotice.tsx` and the bridge contract shape-unchanged.

## 1. Child tracking and restart serialization (D4, D5)

- [x] 1.1 In `backend-process.ts`, stop nulling `this.child` before `kill()`; null it only in the `exit` handler for that specific child
- [x] 1.2 Route `restart()` and the `scheduleRestart` timer through one guarded spawn path with an in-flight flag; repeat clicks return current state without double-spawn
- [x] 1.3 Make `restart()` await the killed child's `exit` (bounded ~3s, checked `stopped` after each await) before spawning the replacement

## 2. Health-driven degrade and recovery (D1, D2)

- [x] 2.1 Add consecutive-failure counter to the 5s `/health` poll; degrade after 2 failures while `running` by calling the bounded `scheduleRestart()` flow (restart count visible in state)
- [x] 2.2 Keep polling in `restarting`/`unavailable`: successful poll + live tracked child restores `running` via the existing connected path and broadcasts state so the banner clears
- [x] 2.3 When restart budget is exhausted, a successful poll sets `unavailable` with an explicit "backend responsive, awaiting manual restart" error string

## 3. Orphan listener guard (D3)

- [x] 3.1 After confirmed child exit and before spawning, probe the backend `httpBaseUrl/health` with a short timeout; if an untracked process answers, set `unavailable` with a `stale backend listener on port <n>` error and skip the spawn
- [x] 3.2 Treat probe connect-failure as "port free" and spawn normally

## 4. Verification

- [x] 4.1 Extend `packages/desktop/test/` with a backend-lifecycle Vitest suite: health blip debounced then restart-counted; recovery restores `running`; double restart spawns exactly one child; stale-listener guard blocks spawn with actionable error (run from repo root `pnpm test`)
- [x] 4.2 Live check in `pnpm dev`: suspend the backend child's HTTP responsiveness (or block the port), confirm the banner shows real restart counts and clears automatically after recovery; confirm manual restart from the stuck state always changes visible state
- [x] 4.3 `pnpm lint` and `pnpm format:check` pass
