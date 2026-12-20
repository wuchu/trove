# Tasks

## 1. Contract and bridge plumbing

- [x] 1.1 Add `IPC.omniboxContextMenu` (`desktop:omnibox-context-menu`) and `EVENTS.omniboxPasteAndGo` (`desktop:omnibox-paste-and-go`) to `packages/desktop/src/ipc/contract.ts`, and mirror them in `packages/ui/src/bridge/types.ts` as additive methods/events; verify `pnpm lint` passes with no unused or missing symbol errors
- [x] 1.2 Expose `omniboxContextMenu(point)` and `onOmniboxPasteAndGo(listener)` in `packages/desktop/src/preload.ts` and the `DesktopBridge` type; verify the preload build via `pnpm --filter desktop build` succeeds and the bridge type compiles

## 2. Pure helpers and unit tests

- [x] 2.1 Add `packages/ui/src/shell/site-chip-state.ts` with `siteChipState(tab)` (internal → hidden, http → insecure, https → secure) and `originOf(url)` (parse failure → null); verify `pnpm vitest run packages/ui/test/site-chip-state.test.ts` passes
- [x] 2.2 Add `packages/ui/src/shell/zoom-chip-state.ts` with `zoomChipState(percent)` and `formatZoomPercent(percent)`; verify the matching Vitest file covers 100, non-100, and missing percent
- [x] 2.3 Add a clipboard normalizer for paste-and-go (trim; empty → null) under `packages/desktop/src/browser/` with a test under `packages/desktop/test/`; verify `pnpm vitest run packages/desktop/test/<helper>.test.ts` passes

## 3. Main-process context menu

- [x] 3.1 Implement the `IPC.omniboxContextMenu` handler in `packages/desktop/src/main.ts` that builds a native menu with undo/redo/cut/copy/paste/select-all roles and a 粘贴并前往 item enabled from the clipboard normalizer; reject senders other than the chrome view; verify `pnpm lint` passes and the handler is reachable from the chrome renderer in the task 6 manual run
- [x] 3.2 On the 粘贴并前往 click, send `EVENTS.omniboxPasteAndGo` with the normalized clipboard text to the chrome renderer; verify in task 6 that a pasted URL, a pasted search phrase, and an empty clipboard behave per spec

## 4. Address-bar chips and popovers

- [x] 4.1 Generalize Shell's popover state from `toolsOpen` to a single `chromePopoverOwner: 'tools' | 'site' | 'zoom' | null` that toggles one native `setChromePopover` flag and closes sibling popovers; verify the tools menu still opens above page content, closes on outside click, and `pnpm test` stays green
- [x] 4.2 Render the leading site chip for page tabs (lock for https, warning + 不安全 for http, hidden on internal tabs) and add its labels/aria to `packages/ui/src/i18n` for both locales; verify `pnpm i18n:check` passes and the chip appears/disappears correctly in task 6
- [x] 4.3 Build the site info popover: origin and security header, decisions filtered by active origin via `permissionDecisionsList`, per-row revoke via `permissionDecisionsRevoke`, 重置此站点 revoking every matching decision, and an empty state; verify pending prompt bubbles hide without deciding (task 6) and `pnpm lint` passes
- [x] 4.4 Render the trailing zoom chip when `zoom.percent` is not 100 with a popover bound to `changeZoom`/`resetZoom`, and refresh zoom on active-tab change; verify per-tab switching and the hide-after-reset behavior in task 6
- [x] 4.5 Update `packages/ui/src/styles/shell.css` so the site chip, zoom chip, and permission badge stay inside the capsule's curved ends without overlap and the text keeps clear; verify at minimum window width in task 6

## 5. Renderer context menu and paste-and-go

- [x] 5.1 Add `onContextMenu` to the address input: focus the field first when blurred (which selects the full URL) and then call `api.omniboxContextMenu({ x, y })`; verify right-click while blurred shows the full URL selected behind the menu in task 6
- [x] 5.2 Subscribe to `onOmniboxPasteAndGo` and submit the text through the same navigate path as Enter, replacing the draft and surfacing blocked-scheme errors identically; verify the blocked-scheme and search-phrase scenarios in task 6
- [x] 5.3 Add every new i18n key for the site chip, zoom chip, popover, and menu to both locale catalogs; verify `pnpm i18n:check` passes

## 6. Integration verification

- [x] 6.1 Run `pnpm test`, `pnpm lint`, and `pnpm format:check` from the repo root and verify all pass
- [x] 6.2 Run the desktop app with `pnpm dev:desktop:ui` under an isolated development profile and verify: https lock / http 不安全 / internal hidden; site info lists only active-origin decisions and revoke + reset affect storage; pending prompt bubble hides without deciding; zoom chip appears, follows tab switches, and hides at 100%; right-click menu on blurred and focused field; paste-and-go for URL, search phrase, blocked scheme, and empty clipboard; chips and badge stay inside the capsule at minimum width
- [x] 6.3 Run `pnpm build` and verify the full workspace typechecks and bundles

## Workflow follow-up

- Archive the change after review requirements are satisfied.
- Verify the archived specs keep the new requirements and that `openspec validate --strict` stays clean.
