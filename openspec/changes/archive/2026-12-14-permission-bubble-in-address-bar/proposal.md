# Proposal

## Why

Site permission requests currently take over the entire window: the main process raises the full-window chrome view above the page ([main.ts:1754](../../../packages/desktop/src/main.ts#L1754)), the Shell paints a full-screen scrim ([shell.css:788](../../../packages/ui/src/styles/shell.css#L788)), Escape counts as deny, and an unanswered request auto-denies after 30 s with an error banner. On the login-walled video and social sites this product exists to capture, a media prompt interrupts the exact workflow it protects, while the page below is dimmed and unclickable. Chrome's model — a small bubble anchored to the address bar, a page that stays interactive, and a request that simply waits — fits both the capture workflow and the address-bar surface this app already owns.

## What Changes

- Replace the permission modal with a non-modal bubble anchored below the address bar. The page stays visible and interactive; only the bubble's own rectangle captures input; the chrome view stays below page content.
- Attribute pending requests to the requesting tab. A request from a background tab waits without a bubble; it appears when that tab becomes active and the address bar is not focused.
- Make the prompt dismissible without deciding: Escape, the bubble's close button, or focusing the address bar hides the bubble while the request stays pending. A toolbar badge shows the active tab's pending count and reopens the bubble.
- Remove the global 30 s auto-deny and its error-banner plumbing. An unanswered request resolves as denied only when the requesting tab navigates away or closes, and is not stored as a decision.
- Keep decision persistence, origin+permission keying, the static allowlist, and the 设置 → 站点权限 review/revoke surface unchanged. The confirm modal (`requestConfirmation`) keeps the existing modal.
- **BREAKING** (internal only): `PermissionQueueSnapshot` gains tab attribution and pending requests are no longer force-resolved by a timer; the Shell's single modal slot stops carrying permission requests.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `desktop-site-permissions`: the prompt surface changes from a queue of modal requests with a 30 s timeout to per-tab pending requests shown in a dismissible address-bar bubble; unanswered requests resolve on navigation/close instead of timeout; the toolbar badge is the way back to a dismissed request.
- `desktop-browser-shell`: view composition adds a trusted permission bubble overlay view positioned below the address field and above page content; the home toolbar gains a permission badge; a pending prompt no longer raises the chrome view.

## Impact

- `packages/desktop/src/permissions.ts` — queue gains tab attribution, loses the timeout; navigation/close resolution.
- `packages/desktop/src/main.ts` — new permission bubble overlay view (create, position, show/hide, load-failure handling), webContents→tab mapping for attribution, permission snapshots no longer call `bringChromeToFront`, per-tab filtering, layout recompute and z-order.
- `packages/desktop/src/ipc/contract.ts`, `packages/desktop/src/preload.ts` — snapshot with tab identity; channels for bubble open/dismiss/resize and the toolbar badge.
- `packages/ui/src/shell/Shell.tsx` — permission requests split out of the confirm modal; toolbar badge; address-field rectangle reporting; Escape/timeout handling removed.
- `packages/ui/pages/permission-bubble.html`, `packages/ui/src/permission-bubble/*` — new trusted overlay page for the bubble.
- `packages/i18n/src/locales/{zh,en}.ts` — bubble and badge strings; modal-only permission strings retired.
- `packages/ui/test/permission-queue.test.tsx` — rewritten for the bubble surface; `packages/desktop/test/permissions.test.ts`, `ipc-contract.test.ts`, window layout tests updated.
- Depends on `fix-capture-permission-popups` (persistence, queue, settings card) and `tab-strip-foundation-and-identity` (tab identity) being merged/archived first; neither capability's requirements are otherwise contradicted.
