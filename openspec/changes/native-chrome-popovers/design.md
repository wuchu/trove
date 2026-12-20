# Design

## Context

See proposal.md — Why. Facts that shape the approach:

- The chrome view is a full-window transparent `WebContentsView` kept **below** page content ([main.ts:2678](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L2678)). The `chromePopover` flag raises it for the tools menu and the site/zoom popovers ([main.ts:4295](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L4295)); `chromePopoverOpen` also suppresses the permission bubble.
- The permission bubble is an in-window `WebContentsView` ([main.ts:1914](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L1914)) attached above page content, sized from the address-field anchor via `computePermissionBubbleRect` ([layout.ts:140](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/window/layout.ts#L140)), with the bubble renderer reporting its height over `permissionBubbleSetHeight`. It competes with the suggestion overlay for the top slot.
- The suggestion strip already proves the target model: an AppKit borderless child panel attached with `addChildWindow`, floating level, system shadow, non-key, fading, following the parent natively ([window_order.mm:765](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/native/window-order/src/window_order.mm#L765)); a WebContentsView overlay remains as fallback.
- The chat sidecar proves the HTML-in-a-second-window model: `BaseWindow` + `WebContentsView` + the same preload and UI partition ([chat-window.ts:437](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/chat-host/chat-window.ts#L437), attached below the main window via the same addon).
- Native menus are already the house style for transient command surfaces: tab context menu and address-field context menu use `Menu.buildFromTemplate(...).popup(...)` ([main.ts:3208](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L3208), [main.ts:4065](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L4065)); main-process localization is `nt()` ([native-i18n.ts:38](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/native-i18n.ts#L38)); ⌘F / ⌘± / ⌘0 are handled globally in `wireShortcuts` ([main.ts:3239](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L3239)).
- Electron is `^43`; `BaseWindow.setParentWindow`, `setVisibleOnAllWorkspaces`, and `showInactive` are available.

## Goals / Non-Goals

**Goals:**

- Tools menu rendered by the window server with no chrome raise and no first-click loss.
- Permission bubble in a real floating window, keeping every dismissal scenario and the existing renderer/state/height IPC.
- Keep the suggestion strip untouched and both surfaces' fallback behavior symmetrical.

**Non-Goals:**

- Migrating the site-info or zoom popovers (they keep the raised-chrome path; `chromePopoverOpen` survives for them).
- Changing the bubble's visual design, copy, height measurement, or the permission queue semantics.
- Converting the suggestion strip or adding Windows/Linux-specific window styling.

## Decisions

### 1. Tools menu: native menu built in main, anchored at the button click

Add `IPC.toolsMenu` (`desktop:tools-menu`), accepted only from `chromeView.webContents`. The handler builds the template in main with `nt('shell.findPlaceholder')`, `nt('shell.menuZoomOut')`, `nt('shell.menuZoomReset', { percent })`, `nt('shell.menuZoomIn')`, separators, and `accelerator` strings (`CmdOrCtrl+F`, `CmdOrCtrl+-`, `CmdOrCtrl+0`, `CmdOrCtrl+`). Percent comes from live zoom state at popup time. `menu.popup({ window: win, x, y })` uses the click point the renderer sends (`event.clientX/clientY`), which is the window-relative position Electron expects.

Accelerators are display-only; the real bindings stay in `wireShortcuts`. The renderer removes the AntD `Dropdown` and `MoreOutlined` stays the button glyph. The unit-testable part — the template descriptor list — moves to `packages/desktop/src/browser/tools-menu.ts` (labels/action ids/enabled), so `main.ts` only maps descriptors to Electron menu items.

*Alternatives considered:* HTML child-window menu (keeps AntD look, adds a renderer and focus policy for no functional gain); AppKit-drawn menu strip (redraws icons/shortcuts; most work, least payoff). System menu wins because the surface is a command menu and the system already owns dismissal, keyboard navigation, and material.

*Dismissal vs. the bubble:* the bubble must hide while the menu is open. Replace its `chromePopoverOpen` input for this case with a `toolsMenuOpen` flag set before `popup()` and cleared in the menu's close callback, which then re-runs `updatePermissionBubble()`. `chromePopoverOpen` continues to suppress the bubble for site/zoom popovers.

### 2. Permission bubble: BaseWindow + WebContentsView, attached as a child window

New module `packages/desktop/src/browser/permission-bubble-window.ts` owns the window:

- `BaseWindow({ frame: false, transparent: true, roundedCorners: true, hasShadow: true, backgroundColor: '#00000000', show: false, focusable: false, resizable: false, movable: false, fullscreenable: false })` with the existing `permission-bubble.html` loaded into a `WebContentsView` (same preload, `persist:ui`) that fills the content bounds.
- `setParentWindow(mainWindow)` attaches it so AppKit moves it with the parent; no per-move listener, mirroring the suggestion strip decision.
- `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` for fullscreen and Space behavior.
- Show with `showInactive()` so the bubble never steals keyboard focus; clicks must land on web contents despite the window not being key — verified in task 5, with the addon `NonactivatingPanel` style as the documented fallback.

The main process keeps the existing `permissionBubbleAnchor` / `permissionBubbleSetHeight` IPC and the same `ensure/show/hide` call sites. Only the host changes: instead of `contentView.addChildView`, it positions the window at `contentOrigin + computePermissionBubbleRect(anchor, height, size)` (screen DIP), updates the frame on layout, height, anchor, and content-size changes, and hides on the same resolver decision. When window creation or load fails, fall back to today's in-window `WebContentsView` path so the request stays actionable.

*Alternatives considered:* AppKit-drawn card (button/label/i18n rewrite); keeping the in-window view (clipping, CSS shadow, z-order jostling). The window host keeps the entire renderer contract and yields a real shadow and unclipped placement.

*Why `BaseWindow` and not `BrowserWindow`:* the chat sidecar precedent and the `addon`/`setParentWindow` attachment path; a child `BaseWindow` also avoids a second `BrowserWindow` participating in the app's window list and menu behavior.

### 3. Window anchor math stays in `layout.ts`

`computePermissionBubbleRect` keeps its signature and stays unit-tested; add `offsetRect(rect, origin)`-style pure helper (or reuse content bounds addition) so the screen frame is `{ x: content.x + rect.x, y: content.y + rect.y }`. Content bounds are already in screen DIP, matching `Menu.popup` and `setBounds`. This keeps all geometry testable without Electron.

### 4. Focus and dismissal semantics do not change

The bubble stays non-key, so the existing dismissal machinery is untouched: the page input guard (`permissionInputAction`), the resolver's `addressFocused`/`omniboxSessionActive`/`confirmOpen` inputs, the badge reopen path, and Escape handling inside the bubble renderer. The only new input is `toolsMenuOpen`. The spec scenario "Does not steal keyboard focus" is satisfied by `showInactive()` plus `focusable: false`.

### 5. Contract additions are additive

`IPC.toolsMenu` in `contract.ts`, `toolsMenu(point)` in `preload.ts` and `bridge/types.ts`. No EVENTS. No change to `permissionBubble*` channels or `chromePopover` shape. The Shell `ChromePopoverOwner` union drops `'tools'`.

## Risks / Trade-offs

- **First click in a non-key window may activate instead of reaching a button** → Verify on macOS with the real bubble; fallback is the addon's non-activating panel style (already used for the strip, where pointer events work on a window that cannot become key).
- **Transparent window + rounded card may lose the system shadow** → macOS derives the shadow from alpha; verify visually, and if it fails keep the CSS shadow inside the window as today.
- **Menu popup while chrome reloads** → the menu is owned by main, so it survives renderer reloads; the renderer's only role is the click point. No new failure path.
- **Fullscreen/Space placement** → `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` mirrors the strip's collection behavior; verify in fullscreen.
- **Two window systems in one surface family** (native suggestion panel, HTML bubble window) → both are child windows above the main window with explicit non-goals against macOS-only styling; the fallback overlay keeps non-mac builds working.
- **Bubble is hidden while the native menu is open** → the menu close callback must always re-evaluate the bubble even if the menu is dismissed by clicking the page; covered by the dismissal scenario.

## Migration Plan

Rebuild main/preload/UI; no data or schema migration. Rollback reverts the commit; the old in-window overlay path remains in the codebase during the change and is removed only after the child-window path proves stable in manual verification.

## Open Questions

(none)
