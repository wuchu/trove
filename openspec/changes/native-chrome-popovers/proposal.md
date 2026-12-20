# Proposal

## Why

Two toolbar surfaces still fake "above the page" layering: the tools menu raises the entire transparent chrome view over page content, which consumes the first outside click, forces the menu to close on any chrome reload, and reorders native views on every open/close; the permission prompt bubble is an in-window `WebContentsView` that is clipped to the window and can only fake depth with a CSS shadow while it competes for the top overlay slot with the suggestion strip. The address-bar suggestion list already moved to a real AppKit child window and proved the "sub window" model: a floating window above the app content with a system shadow that follows the main window. The remaining two popovers should use the same model instead of stack-raising hacks.

## What Changes

- **Tools menu becomes a native macOS menu.** The trailing 更多 button calls a new sender-checked IPC; the main process builds the find/zoom menu with the existing native i18n strings (`nt()`), shows each item's accelerator, and pops it as a system `NSMenu`. The chrome view is no longer raised for the tools menu, and the `tools` owner leaves the chrome-popover state.
- **Permission prompt bubble becomes a floating HTML child window.** A borderless, transparent, shadowed child window attached to the main window hosts the existing `permission-bubble.html` entry with the same preload and the same state/height IPC. It is positioned from the address-field rectangle in screen coordinates, follows window moves natively, may extend past the window edge, and is shown without taking keyboard focus. Dismissal semantics are unchanged: page input dismisses without deciding, Escape dismisses, address focus and the suggestion session defer it, and the tools menu hides it.
- **Fallback stays.** If the child window cannot be created or loaded, the existing in-window overlay path keeps working, matching the suggestion strip's native/fallback split.
- Explicit non-goals: no change to permission queue semantics, decision storage, site-info or zoom popovers (they keep the raised-chrome path), suggestion strip behavior, or the tools menu item set/order.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `desktop-browser-shell`: the permission bubble renders in its own floating child window instead of an in-window overlay; the tools menu is a native menu rendered by the window server instead of a raised-chrome dropdown; view stacking and transparency requirements drop the tools-menu raise path.
- `desktop-site-permissions`: the dismissible address-bar bubble requirement is restated for a non-activating floating window while keeping every dismissal and pending-request scenario unchanged.

## Impact

- `packages/ui/src/shell/Shell.tsx` — remove the `Dropdown`, drop the `tools` popover owner, add the tools-menu IPC call from the button click.
- `packages/desktop/src/main.ts` — native tools menu construction and handler; permission bubble window host replacing (with fallback) the in-window view; remove the tools branch from the chrome-popover raise path.
- `packages/desktop/src/browser/` — new permission-bubble window module; existing bubble resolver unchanged.
- `packages/desktop/src/ipc/contract.ts`, `packages/desktop/src/preload.ts`, `packages/ui/src/bridge/types.ts` — additive `toolsMenu` channel.
- No dependency or storage change; i18n reuses existing `shell.menuZoom*` / `shell.findPlaceholder` / `shell.moreTools` keys through `native-i18n`.
- Sequenced after `omnibox-chrome-affordances` is archived; that change owns the current raised-chrome popover bindings.
