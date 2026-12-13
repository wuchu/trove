# Design

## Context

See `proposal.md` — Why. The constraints that shape this design:

- The window is composed from a **full-window transparent `chromeView`** with page/section views layered above it ([main.ts:123](../../../packages/desktop/src/window/layout.ts#L123), [main.ts:2189](../../../packages/desktop/src/main.ts#L2189)). Chrome DOM is therefore clipped to the top ~96 px wherever page content is above it, and raising chrome blocks the whole page (`bringChromeToFront`, [main.ts:1754](../../../packages/desktop/src/main.ts#L1754)).
- The **omnibox overlay** already establishes the sanctioned pattern for trusted UI above page content: a dedicated `WebContentsView`, positioned from the address field's rectangle in window coordinates, attached below overlays and raised on demand ([main.ts:1970](../../../packages/desktop/src/main.ts#L1970), `computeOmniboxOverlayRect` in `window/layout.ts`).
- Permission decisions are persisted per profile and the queue is **partition-scoped** (`PermissionQueue`, `permissionQueueFor`), installed once per web session in `security.ts`.
- Tab identity exists (`tabRuntime`, `BrowserTabState`), but `PermissionQueueSnapshot` has no tab attribution today.
- The Shell currently multiplexes confirmations and permission requests through one `modal` variable and renders a full-screen `#modal-layer`.

## Goals / Non-Goals

**Goals:**

- Non-modal permission prompt anchored to the address bar; page stays visible, interactive, and unraised.
- Pending requests attributed to the requesting tab; background requests wait for their tab.
- Dismiss-without-deciding, with a toolbar badge as the way back.
- Remove timer-driven auto-deny and its error-banner path; deny on navigation/close instead.
- Keep persistence, decision keying, the static allowlist, the confirm modal, and the settings revocation surface untouched.

**Non-Goals:**

- A general site-information / lock-icon panel in the address bar.
- Pending or in-use permission indicators on tab tiles.
- Automatic quiet-UI blocking or heuristics for specific permission types.
- Reworking `requestConfirmation` (it keeps the modal and its 30 s timer).
- Changing decision persistence, clear-site-data semantics, or the `站点权限` settings card.

## Decisions

### 1. Bubble lives in its own overlay `WebContentsView`

A new trusted view (`permission-bubble.html`) is prepared on first use and reused, positioned directly below the address field, attached above page content and the Capture/Chat overlays, and hidden for non-Home destinations, while the tools menu is open, or while a confirmation modal is up.

Alternatives rejected:

- **Shell DOM** — can never paint over the page view; clipped below the toolbar.
- **Raise chrome with a transparent bubble** — a raised full-window `WebContentsView` swallows pointer input for the entire window; there is no per-region input pass-through.
- **Reuse the omnibox overlay view** — suggestions and prompts have different focus, dismissal, and height behavior; sharing one state machine would couple two unrelated lifecycles.

The view follows the omnibox overlay's failure handling: if it cannot load, log, keep the request pending, and retry on a later request.

### 2. Queue snapshot carries attributed requests; consumers filter

`PermissionQueueSnapshot` becomes `{ requests: PermissionRequestState[] }` with `tabId` (nullable when the requester is not a tracked tab, e.g. mid-destruction) on each request. The queue stays partition-scoped and UI-agnostic:

- the chrome UI filters by the active tab id for the toolbar badge;
- the main process filters for bubble visibility.

Alternative rejected: main emitting only the active tab's head couples the queue to tab activation and makes `permissions.ts` untestable in isolation.

Attribution is a resolver injected at construction (`tabIdFor(webContents)`), implemented in `main.ts` against `tabRuntime`; `installSessionPermissionHandlers` already receives the `webContents`, so `security.ts` needs no signature change beyond passing it through.

### 3. Timeout removal, navigation/close resolution

Drop `PERMISSION_TIMEOUT_MS`, the per-request timer, the `notice` field, and the Shell `shellError` banner for timeouts. Add `resolveTab(tabId, allowed = false)` to the queue and call it from:

- `did-start-navigation` when `isMainFrame && !isInPlace` (main-frame cross-document navigation);
- tab destruction/close.

Dismissal never resolves a request; only an explicit answer, navigation, close, or partition disposal does. This matches the addressed UX failure (prompts that "never end" because dismissing one surfaced the next) without leaving sites hanging on a 30 s timer.

### 4. Dismiss semantics and auto-show suppression

- Auto-show when: Home active, the request belongs to the active tab, the address field is not focused, no tools popover or confirmation is open, and this request id has not been dismissed.
- Dismiss paths: Escape (from page or bubble), the bubble's close control, pointer/scroll interaction with the page, or focusing the address field. All hide the bubble and keep the request pending.
- The toolbar badge is visible whenever the active tab has pending requests and reopens the bubble (`permissionBubbleOpen`). New request ids clear the dismissal.
- The bubble does not take keyboard focus on show; the page keeps typing. While visible, main listens to the tab's `input-event` for Escape (dismiss and prevent page handling) and pointer/wheel (dismiss but let the event continue). The listener is attached only while the bubble is visible.

### 5. Geometry: rect from chrome, height from bubble page

The address field's rendered rectangle comes from the chrome UI (same `currentAddressRect()` pattern used for the omnibox), reported whenever the bubble state changes, on window resize, and on rail/panel toggles. The bubble page reports its measured content height; main clamps the width to the window, anchors `y = rect.y + rect.height + 4`, and repositions on layout changes. A fixed height is rejected because origin and requesting-URL lines wrap on narrow windows.

### 6. Layering cleanup

`permissionPromptActive()` stops gating `attachActiveContent` and `lowerChromeBelowContent`; chrome is raised only for the tools popover and confirmations. The bubble view joins `contentOverlays()` so content switching never re-adds over it, and it is hidden while a confirmation modal is open (chrome raised) and restored after.

## Risks / Trade-offs

- **Pending requests can outlive user attention** (no timeout) → the badge is always visible for the active tab; background requests surface on tab activation; navigation/close denies. Documented behavior for sites that wait on `getUserMedia`.
- **Focus behavior** — the bubble does not steal focus, so Escape is intercepted through `input-event` on the page webContents; if a future Electron removes that event, Escape would only work when the bubble itself is focused. Mitigation: cover both paths and test with the pinned Electron 43.
- **`input-event` volume** — mouse move events can be hot; the listener is attached only while the bubble is visible and ignores `mouseMove`.
- **Snapshot shape change** ripples into `preload`, `Shell`, `ipc-contract` tests, and the queue UI test; all are in scope and updated together.
- **Stacked change ordering** — the `desktop-site-permissions` delta uses MODIFIED requirements that only exist after `fix-capture-permission-popups` is archived. Implementation does not depend on archiving; archive this change afterwards.
- **Untracked requester** (no `tabId`, e.g. a view being torn down) → treated as non-displayable; it stays pending and resolves on dispose.

## Migration Plan

Single desktop app, no data migration. Land code and contract together; run `pnpm test` and the desktop check scripts. Manual verification on the `development` profile: a media-requesting page must show the bubble without dimming, keep scrolling/clicking usable, dismiss on Escape/click/address focus, reopen from the badge, deny on tab navigation, and preserve stored decisions across restart.

## Open Questions

None that change the specs, approach, or task breakdown.
