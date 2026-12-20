# Tasks

## 1. Contract and bridge plumbing

- [ ] 1.1 Add `IPC.toolsMenu` (`desktop:tools-menu`) and a `{ x: number; y: number }` payload to `packages/desktop/src/ipc/contract.ts`, and mirror the method in `packages/ui/src/bridge/types.ts`; verify `pnpm lint` passes with no unused or missing symbol errors
- [ ] 1.2 Expose `toolsMenu(point)` in `packages/desktop/src/preload.ts` and the `DesktopBridge` type; verify `pnpm --filter desktop build` succeeds and the bridge type compiles

## 2. Native tools menu

- [ ] 2.1 Add `packages/desktop/src/browser/tools-menu.ts` exporting a pure descriptor list (find, separator, zoom out, zoom reset with percent, zoom in; accelerators `CmdOrCtrl+F`, `CmdOrCtrl+-`, `CmdOrCtrl+0`, `CmdOrCtrl+=`) with a unit test under `packages/desktop/test/tools-menu.test.ts`; verify `pnpm vitest run packages/desktop/test/tools-menu.test.ts` passes
- [ ] 2.2 Implement the `IPC.toolsMenu` handler in `packages/desktop/src/main.ts`: reject senders other than the chrome view, map descriptors to Electron menu items with `nt()` labels, `popup({ window: win, x, y })`, and toggle a `toolsMenuOpen` flag around the popup with `updatePermissionBubble()` on close; verify a menu click triggers find / zoom exactly like the shortcuts and no chrome view is raised
- [ ] 2.3 Add `toolsMenuOpen` to `resolvePermissionBubbleView` inputs and the `main.ts` call site so an open menu suppresses the bubble; extend the resolver tests under `packages/desktop/test/` to cover the new input; verify the matching Vitest file passes
- [ ] 2.4 Update `packages/ui/src/shell/Shell.tsx`: remove the AntD `Dropdown`, drop `'tools'` from `ChromePopoverOwner`, and have the 更多 button call `api.toolsMenu({ x, y })` with the click point; keep the button glyph and the site/zoom popovers unchanged; verify the tools menu opens over page content on the first click and site/zoom popovers still raise chrome in task 6

## 3. Permission bubble floating window

- [ ] 3.1 Add `packages/desktop/src/browser/permission-bubble-window.ts` that creates a frameless transparent `BaseWindow` with a system shadow hosting `permission-bubble.html` in a `WebContentsView` (same preload and `persist:ui`), attaches it with `setParentWindow`, sets visible-on-all-workspaces including fullscreen, shows with `showInactive()`, and destroys cleanly; verify a notification request shows the bubble in the floating window in task 6
- [ ] 3.2 Switch `main.ts`'s bubble `ensure/show/hide` path to the window host when it is available, positioning the window from `getContentBounds()` plus `computePermissionBubbleRect`, and re-positioning on layout, anchor, and measured-height changes; keep the existing in-window `WebContentsView` as fallback; verify the bubble stays aligned below the address field across resize, capture toggle, and docked chat in task 6
- [ ] 3.3 Add a pure content-origin offset helper to `packages/desktop/src/window/layout.ts` with a unit test in `packages/desktop/test/`; verify the geometry test passes with negative/zero origins and clamping
- [ ] 3.4 Verify focus and first-click behavior: with `focusable: false`, the first click on 允许/拒绝 must register and keyboard focus must stay with the page or address field; if the first click is swallowed, apply the addon non-activating panel style as the fallback and re-verify
- [ ] 3.5 Verify dismissal parity in the floating window: page click/scroll hides without deciding, Escape hides and keeps the request pending, badge reopens, address focus and an open suggestion session defer it, and opening the tools menu hides then re-shows it; confirm the window is destroyed on app quit with no leftover child windows

## 4. Integration verification

- [ ] 4.1 Run `pnpm test`, `pnpm lint`, and `pnpm format:check` from the repo root and verify all pass
- [ ] 4.2 Run `pnpm dev:desktop:ui` under an isolated development profile and verify: tools menu over an opaque page, the Capture panel, and a docked chat with first-click items and no chrome flash; bubble shadow and placement, including extending past the window edge in fullscreen; window drag keeps the bubble anchored; every dismissal path from task 3.5
- [ ] 4.3 Run `pnpm build` and verify the full workspace typechecks and bundles

## Workflow follow-up

- Land this change after `omnibox-chrome-affordances` is archived; that change owns the current raised-chrome popover bindings.
- Archive the change after review requirements are satisfied.
- Verify the archived specs keep the new requirements and that `openspec validate --strict` stays clean.
