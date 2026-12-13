# Tasks

## 1. Permission queue and IPC contract

- [x] 1.1 Replace `PermissionRequestState`/`PermissionQueueSnapshot` with attributed requests (`tabId`, `requests: PermissionRequestState[]`, no `notice`/`current`/`pending`) in `packages/desktop/src/ipc/contract.ts` and `packages/ui/src/bridge/types.ts`; update `packages/desktop/test/ipc-contract.test.ts` and verify `pnpm vitest run packages/desktop/test/ipc-contract.test.ts`.
- [x] 1.2 Rework `packages/desktop/src/permissions.ts`: add a `tabIdFor(webContents)` resolver option, remove the request timer/`notice`/`expire`, add `resolveTab(tabId)` that denies pending requests without storing decisions, and keep `dispose()` denying; extend `packages/desktop/test/permissions.test.ts` for attribution, no auto-expiry, and `resolveTab`, and verify `pnpm vitest run packages/desktop/test/permissions.test.ts`.
- [x] 1.3 Wire attribution and resolution in `main.ts`: build the resolver from `tabRuntime`, pass `webContents` through `installSessionPermissionHandlers` in `security.ts`, deny pending requests on main-frame cross-document `did-start-navigation` (`!isInPlace`) and on tab close; verify the queue tests still pass and `pnpm --filter desktop build` succeeds.

## 2. Bubble view, geometry, and layering

- [x] 2.1 Add a pure `resolvePermissionBubbleView` decision module under `packages/desktop/src/browser/` covering Home section, active-tab ownership, dismissal suppression by request id, address-field focus, tools popover, and confirm modal; add `packages/desktop/test/permission-bubble.test.ts` and verify it passes.
- [x] 2.2 Add `computePermissionBubbleRect` (anchor below the address rect, clamp to window, measured height) to `packages/desktop/src/window/layout.ts`; extend `packages/desktop/test/layout.test.ts` for anchoring, clamping, and zero-height edge cases and verify it passes.
- [x] 2.3 Implement the trusted bubble `WebContentsView` in `main.ts`: create/configure/load with retry, show/hide/raise, height reporting from the page, hide for non-Home, tools menu, and confirmation modal, dismiss on page `input-event` (Escape prevented, pointer/wheel allowed through), and re-evaluate on tab activation, section change, popover change, and address focus; remove `bringChromeToFront` from permission emission and stop letting pending permissions gate chrome lowering; verify `pnpm vitest run packages/desktop/test/layout.test.ts packages/desktop/test/window-order.test.ts` and a `pnpm dev:desktop:ui` smoke run.
- [x] 2.4 Add IPC and preload plumbing: bubble state push to the bubble page, badge/open/dismiss/rect/height channels, and attribute the `agentTestPermission` test hook to the active tab; update `packages/desktop/test/ipc-contract.test.ts` and verify with `pnpm vitest run packages/desktop/test/ipc-contract.test.ts`.

## 3. Prompt surface UI

- [x] 3.1 Create `packages/ui/pages/permission-bubble.html` and `packages/ui/src/permission-bubble/*` (component, styles, entry): origin, differing requesting URL, pending count, allow/deny/close, Esc-to-dismiss, and measured-height reporting; share the permission label map with the Shell; add `packages/ui/test/permission-bubble.test.tsx` and verify it passes.
- [x] 3.2 Split the Shell modal so it only renders confirmations; add the toolbar permission badge (active-tab pending count) that opens the bubble, report the address-field rectangle on state changes/resize, defer the bubble when the address field is focused, and remove the timeout notice and Esc-deny paths; rewrite `packages/ui/test/permission-queue.test.tsx` for badge/bubble behavior and verify it passes.
- [x] 3.3 Add zh/en strings for the bubble and badge, retire modal-only permission strings, and verify `pnpm lint` plus the locale key tests (`pnpm vitest run packages/ui/test` includes i18n parity checks if present).

## 4. Integration verification

- [x] 4.1 Update `packages/desktop/scripts/check-agent-panel.cjs` permission assertions to the bubble/badge surface (keep the confirm-modal assertions) and verify `pnpm --filter desktop check:agent-panel` passes.
- [x] 4.2 Run `pnpm test` and `pnpm lint` repo-wide; fix any contract or script fallout.
- [x] 4.3 Manual verification on the `development` profile: a media-requesting page shows the bubble without dimming, page stays interactive, Escape/click/address focus dismiss without deciding, the badge reopens the request, background-tab requests wait for activation, navigating away denies, and stored decisions survive restart.

## Workflow follow-up

- Archive `fix-capture-permission-popups` before archiving this change so the MODIFIED `desktop-site-permissions` delta applies to an existing spec.
- Archive this change after implementation and review, then verify the merged `desktop-site-permissions` and `desktop-browser-shell` specs.
