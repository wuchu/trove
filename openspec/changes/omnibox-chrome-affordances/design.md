# Design

## Context

See proposal.md for motivation. Constraints that shape the approach:

- The chrome renderer is a full-window `WebContentsView` kept **below** page content most of the time (`lowerChromeBelowContent`, [main.ts:2546](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L2546)). It is raised above content only through the existing `chromePopover` flag ([main.ts:4117](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L4117)), which the toolbar tools menu already uses via `setChromePopover` in [Shell.tsx:439](file:///Users/wuchu/Downloads/projecs/trove/packages/ui/src/shell/Shell.tsx#L439). While raised, an outside click lands on the transparent chrome document, closes the popover, and then lowers chrome again.
- The permission prompt bubble is a separate anchored `WebContentsView` ([main.ts:1900](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L1900)); it is suppressed while the address field is focused and re-evaluated by `updatePermissionBubble()`.
- Security state and zoom already exist: `BrowserTabState.secure` ([contract.ts:249](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/ipc/contract.ts#L249)), per-tab `zoomGet`/`zoomSet`/`zoomReset`, and the `onZoom` event.
- Stored permission decisions already have list/revoke/clear IPC ([bridge types:299-314](file:///Users/wuchu/Downloads/projecs/trove/packages/ui/src/bridge/types.ts#L299)); the settings section consumes them today.
- The address input is a plain `<input>` in `.address-field` ([Shell.tsx:898](file:///Users/wuchu/Downloads/projecs/trove/packages/ui/src/shell/Shell.tsx#L898)) with no context-menu handling; Electron provides no default menu for it.
- `stabilize-omnibox-during-load` and `chrome-surface-and-load-progress` are editing the same address-field and `main.ts` regions; this change lands after both.

## Goals / Non-Goals

**Goals:**

- Give the address field a trustworthy leading site state, a visible zoom state, and a native edit menu without adding new renderer views.
- Reuse the existing chrome-popover raise path and existing permission-decision IPC; no new storage.
- Keep the address-editing session and suggestion overlay semantics intact.

**Non-Goals:**

- Bookmarks/star, certificate details, cookie or site-data clearing, translate/reader/extensions entries (proposal non-goals).
- Changing the permission prompt queue, decision keys, or settings UI.
- Adding popovers for other toolbar affordances.

## Decisions

### 1. Render both popovers in the chrome view and reuse `chromePopover`

Render the site info and zoom popovers as Ant Design popovers anchored to their chips inside the chrome renderer, and raise chrome through `api.setChromePopover(true)` while open. This is the mechanism the tools menu already proves out, including first-click dismissal and glass rendering.

Alternatives considered:

- *Dedicated overlay `WebContentsView` per popover (permission-bubble style)*: duplicates view creation, bounds, ready-state, anchoring and dismissal wiring; the site info content is trusted chrome UI, not page-adjacent content.
- *Native `Menu` for site info*: cannot present a revocable decision list with an empty state or inline buttons naturally; menus are transient and not screen-reader friendly for a management surface.
- *Zoom chip as a reset button*: cheaper, but loses in-place −/+ control that the tools menu already models; the popover costs one small component.

### 2. One chrome-popover owner instead of a tools-only boolean

Replace Shell's `toolsOpen`/`toolsOpenRef` binding with a single `chromePopoverOwner: 'tools' | 'site' | 'zoom' | null`. `setChromePopover(owner)` calls `api.setChromePopover(Boolean(owner))` only on open/close transitions; opening any owner closes the others. This prevents two popovers from fighting over the single native flag and keeps the existing main-process contract (`chromePopoverOpen` stays a boolean).

### 3. Site chip derives visibility from the active tab

`siteChipState(tab)` is a pure helper: internal tab → hidden; `http` → `{ visible: true, insecure: true }`; `https` → `{ visible: true, insecure: false }`; otherwise hidden. The chip is a leading `<button>`; secure state shows a lock icon with an aria-label, insecure state adds the visible text 不安全 and an explanatory tooltip. It uses the committed `tab.url`, so pending navigations do not flip it. The chip reflects the active tab via the existing `useDesktopEvent(api.onTabs, setTabs)` state.

### 4. Site info popover reuses decision IPC and filters by origin

On open, call `permissionDecisionsList()` and keep entries whose `origin` equals `new URL(tab.url).origin`. Each row shows the permission id (as the settings table does today), its allow/deny outcome, and a 撤销 action calling `permissionDecisionsRevoke(origin, permission)`. 重置此站点 revokes every filtered entry, then refreshes the list. No decision for another origin is shown or touched. The header shows the origin and a security line from `tab.secure`. Pending requests are never listed — the prompt bubble owns them. Opening site info while a prompt bubble is visible follows the address-focus rule: the bubble hides without deciding, and its badge remains.

### 5. Zoom chip reflects `zoom.percent` and re-queries on tab switch

Show the trailing chip only when `zoom?.percent` is defined and not 100, rendering `${percent}%`. The popover offers 缩小 / 重置 / 放大 wired to the existing `changeZoom` / `resetZoom` helpers. Because zoom is per-tab, subscribe to active-tab changes (or refresh via `zoomGet`) so the chip never shows the previous tab's percentage.

### 6. Context menu is native in main; paste-and-go resolves in the renderer

The input gets an `onContextMenu` handler: if it is not focused, focus it first — the existing focus path replaces the value with the full URL and selects it, so role-based 复制 yields the complete URL. Then call a new `api.omniboxContextMenu({ x, y })`. Main builds `Menu.buildFromTemplate` with `undo`/`redo`/`cut`/`copy`/`paste`/`selectAll` roles and a custom 粘贴并前往 item enabled when `clipboard.readText().trim()` is non-empty. The custom item sends `EVENTS.omniboxPasteAndGo` with the clipboard text to the chrome renderer; the renderer submits it through the same `api.navigate` path as Enter, so search/URL/internal-route resolution and the blocked-scheme error stay in one place.

Alternatives considered:

- *Navigate directly in main*: duplicates the renderer's error presentation (`blocked-scheme` → unsupported-address message) and bypasses draft replacement.
- *Renderer-only menu (custom HTML)*: would need to paint inside the raised chrome view anyway and loses native clipboard semantics; native roles are simpler and match the tab context menu.

The handler checks `event.sender === chromeView.webContents`; nothing new is exposed to page or omnibox overlay senders.

### 7. Contract additions are additive

Add `IPC.omniboxContextMenu` (`desktop:omnibox-context-menu`) and `EVENTS.omniboxPasteAndGo` (`desktop:omnibox-paste-and-go`), with preload methods `omniboxContextMenu(point)` and `onOmniboxPasteAndGo(listener)` mirrored into `bridge/types.ts`. No existing channel changes shape.

### 8. Pure helpers with unit tests

- `siteChipState(tab)` — visibility, insecure flag.
- `zoomChipState(percent)` / `formatZoomPercent(percent)` — visibility and label.
- `originOf(url)` for decision filtering (URL parsing failure → no decisions).
Tests live under `packages/ui/test/` next to `omnibox-state.test.ts`, following the repo convention.

## Risks / Trade-offs

- **Raised chrome consumes the first outside click** → Existing tools-menu behavior; opening a popover is explicit and Escape closes it. Document in the manual test matrix rather than adding a new click-through layer.
- **Popover clipped at narrow widths** → Anchor site info with `bottomLeft` placement on the chip and zoom with `bottomRight`; Ant Design collision handling keeps them on-screen. Verify at minimum window width.
- **Permission bubble precedence regressions** → `updatePermissionBubble()` already runs when the popover flag changes; test the pending-request + site-chip combination and confirm the badge survives.
- **Zoom chip lags a tab switch** → Refresh `zoom` on active-tab change instead of trusting the last `onZoom` payload; assert per-tab switching in the manual matrix.
- **Paste-and-go lost if chrome reloads** → The menu is only reachable from the live chrome view; a lost event is a no-op, and the clipboard content remains available for a normal paste.
- **Same-region conflicts with the two in-flight changes** → Land this after `stabilize-omnibox-during-load` and `chrome-surface-and-load-progress`; the popover-owner refactor touches lines those changes are already editing.

## Migration Plan

No data migration: the change is additive UI plus two additive IPC channels and reads existing decision storage. Rollback is reverting the commit; no stored schema, session files, or user preferences are written by this change.
