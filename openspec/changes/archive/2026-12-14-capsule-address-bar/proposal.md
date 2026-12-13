# Proposal

## Why

The Home address bar renders as a 32px-tall rectangle with a 6px corner radius, which reads as a soft box rather than the capsule address field used by Chrome and other macOS browser chrome. The user wants fully rounded (50%) ends so the address surfaces feel consistent with the pill language of the window chrome, including matching the start page's hero search field.

## What Changes

- The Home toolbar address field (`#address`) renders as a capsule: its corner radius equals half its height, so both ends are perfect semicircles (stadium shape), not a literal `50%` ellipse.
- The permission badge stays fully inside the capsule's curved trailing end; its right inset increases so it does not overlap the arc. Badge behavior (pending count, click to reopen the bubble) is unchanged.
- The start page hero search field adopts the same capsule shape so the two address-input surfaces match.
- Focus, disabled, permission-padding, and glass-state treatments keep their current colors and only inherit the new shape.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `desktop-omnibox`: The address bar's visual shape becomes a capsule, and the start page search field matches it; the permission badge must remain fully inside the curved end.

## Impact

- `packages/ui/src/styles/shell.css` — `#address`, `.address-field.has-permission`, `.permission-badge`.
- `packages/ui/src/sections/start/start.css` (and/or the Ant Design input wrapper override) for the start page search field.
- No main-process, IPC, or measurement-contract changes: the address-field rectangle reported for the omnibox overlay and permission bubble stays the same element bounds.
- No dependency changes.
