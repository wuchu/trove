# Tasks

## 1. Quit-phase flag and publisher guards

- [x] 1.1 In `packages/desktop/src/main.ts`, add a module-level `publishQuiesced` flag and set it as the first statement of the `will-quit` handler (before `historyStore`/`agentRunStore` close), so a late event cannot observe closed storage with publishing still armed. Verify by reading the handler ordering.
- [x] 1.2 Early-return from `publishState`, `publishTabs`, `broadcastCopilot`, and `broadcastToUi` while `publishQuiesced` is set; in `broadcastToUi` also skip the `chromeView` send when its webContents is destroyed. Verify with a focused Vitest regression (see 2.1) plus `pnpm lint` passing on the file.

## 2. Reference release ordering and tests

- [x] 2.1 In `will-quit`, set `chatStore = null` immediately before `agentRunStore?.close()`, mirroring the `historyStore` null-out. Add `packages/desktop/test/quit-publish-quiesce.test.ts` (run from the repo root: `pnpm test`) exercising the guarded choke points after simulated teardown: publish calls are inert, no store query happens, and pre-teardown publishing still runs.
- [x] 2.2 Run the full suite green from the repo root (`pnpm test`) and `pnpm --filter desktop build` (or `pnpm build:desktop`) to confirm main-process compilation.

## 3. Live quit check

- [x] 3.1 Launch the app against a temporary `BMR_HOME` development profile with a tab loading a page and the chat panel open, press Cmd+Q, and confirm the process exits with no crash dialog and no new `The database connection is not open` record in that profile's `logs/errors-*.log`.

## Workflow follow-up

- Sync the delta into `openspec/specs/desktop-browser-shell/spec.md` and archive `quit-publish-quiesce` per the usual archive flow (validate --strict first).
