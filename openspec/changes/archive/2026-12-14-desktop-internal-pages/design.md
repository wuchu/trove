# Design

## Context

See `proposal.md` for motivation and `specs/` for the behavioral contract. The constraints that shape
this design:

- Electron binds a preload script to a `WebContentsView` at creation time, so trust cannot vary by
  origin inside one view. Today that boundary is "page view = no preload, section view = trusted
  preload" and the main process trusts a fixed sender list (chrome, capture, section views).
- Section pages are already self-contained UI-built documents (`library.html`, `tags.html`,
  `automations.html`, `desktop-settings.html`) loaded from `file://` or the Vite dev server into
  `persist:ui` views. The chrome renders the title band, rail, toolbar, and tab strip.
- Layout is computed in `window/layout.ts` from `section`, rail width, chat dock, and capture state.
- Browser session storage currently accepts `http(s)` pages only; the reopen stack stores URL
  strings; omnibox history records `http(s)` visits.
- Automation scheduling, media ingestion, tagging, thumbnails, AI processing, chat, and agent runs
  already live in the main/app processes; capture sessions are bound to a page tab id.

## Goals / Non-Goals

**Goals:**

- One tab model for web pages and application pages, with URL-addressable internal routes.
- A real `trove:` origin whose navigation, history, session restore, and reopen semantics match
  web pages as closely as the preload constraint allows.
- Preserve the existing trust boundary: web content never receives the app preload or IPC.
- Keep backend work independent of tab lifecycle.

**Non-Goals:**

- Cross-boundary back/forward history (back from an internal page into the previous web page) in
  this change.
- Making `trove://` reachable by web content or by ordinary link navigation.
- Drag-to-reorder tabs, pinning, or tab groups.
- Changing the backend task scheduler, capture pipeline, or provider layer.

## Decisions

### 1. Adopt a real privileged `trove:` scheme

Register `trove` with `protocol.registerSchemesAsPrivileged` before app-ready
(`standard`, `secure`, `supportFetchAPI`, `stream`) and install `protocol.handle('trove', ...)` on
the `persist:ui` session:

- `trove://<route>/` → the corresponding built HTML entry.
- asset paths → the UI build output, with a path-traversal guard.
- unknown hosts → the in-app not-found document.

Alternatives considered:

- **Virtual URL only** (`file://` behind a displayed `trove://` string): less work, but the URL
  would not be real, origin-based CSP would stay `file://`, and every consumer would keep a mapping
  hack. Rejected because the goal is "internal pages are pages".
- **Trusted preload on every tab and origin-checked IPC**: collapses the view-level trust boundary
  into URL checks; any sender-validation bug exposes `window.desktop` to web content. Rejected.
- **`protocol.handle` returning `net.fetch(file://)`**: requires `bypassCustomProtocolHandlers`
  care; a direct `fs` stream keeps the origin clean.

Dev-mode serving: the handler serves from `UI_DIR` in packaged builds. In development the first
spike proxies requests to the Vite dev server (deterministic HMR host/port in `vite.config`). If
HMR cannot be made to work through the custom origin, the documented fallback is: dev loads the
Vite URL into the same trusted view while the tab/address/session layer still uses the canonical
`trove://` route. Production behavior is unaffected either way.

### 2. Tab kind model with per-tab views; delete the section singleton

`TabRuntime` gains `kind: 'page' | 'internal'` and, for internal tabs, `route`. Internal tabs create
their own `WebContentsView` with the `persist:ui` partition and the app preload; page tabs keep the
existing sandboxed, preload-free preferences per partition.

- `sectionRuntime`, `activateSection`, `sectionActivate`, `navSetCollapsed`, `activeSection`,
  `navCollapsed`, and the section broadcast state are removed.
- `tabState()` resolves internal titles from locale keys and URLs from the route, and reports
  `kind` so the strip can render the route icon and skip favicon work.
- All tab verbs (activate, close, duplicate, reopen, close-others, jump-to-number, cycle) stop
  filtering by destination; the `atBrowserDestination()` guards disappear.
- Renderer recovery recreates the view with the preferences of the tab's kind.

### 3. Cross the trust boundary by swapping the tab's view

Any trusted navigation that crosses kinds (`page → trove` from the address bar, `trove → http(s)`
from the address bar) replaces the current tab's view:

1. Create the replacement view with the target kind's preferences.
2. Attach it below overlays, load the target, then hide and close the previous web contents.
3. Keep the tab id, strip position, and owner; clear that tab's navigation history.

This reuses the existing `recoverTab` replacement pattern. Within `trove` routes navigation stays in
the same view, so internal pages get normal history.

Guards:

- Page tabs' `will-navigate`/`setWindowOpenHandler` map `trove://` targets to "open a new internal
  tab" instead of loading them in the page view.
- Internal tabs only load `trove://`; `will-navigate` to other schemes opens a page tab instead
  (links) or is blocked (programmatic top-level navigation).
- Only the trusted navigate path (`navigate`, omnibox accept, menu, start page) can create internal
  tabs.

### 4. Trusted sender set and per-page state

The IPC trust check becomes: chrome view, capture view, or any live internal-tab view. Page tabs
stay untrusted.

The media library page owns its 媒体库/回收站 switch, counts, and connection indicator. The
`libraryToolbar*` IPC channels, their bridge typings, and the title-band widget are deleted. Each
internal page instance refreshes its own data on activation; global data flows through the existing
backend broadcasts.

### 5. Session, reopen, and history formats

- Session file v3 stores an ordered list of `{ kind, url }` where internal entries carry the
  canonical route; v2 files load as page-only. Unknown or invalid entries are dropped, and an empty
  result falls back to one `trove://start/` tab.
- The reopen stack stores tab descriptors (URL or route) instead of bare URLs.
- Omnibox history accepts `trove://` routes except `trove://start/`; titles come from the locale
  keys. Deduplication and ranking treat internal URLs like any other URL.

### 6. Start page and entry points

`trove://start/` is an internal page built from the UI package. It offers:

- an address/search field that calls the trusted navigate bridge (the main process swaps the tab to
  a page view in place), and
- shortcut buttons that link to the other routes through normal `trove://` navigation.

`Cmd+T` and the strip's new-tab control open it. The application menu lists the five routes
(`Cmd+Shift+1..5`) and opens each in a new internal tab after the active tab. Unshifted `Cmd+1..8`
and `Cmd+9` keep their tab-jump behavior across both kinds.

### 7. Layout and glass without a rail

- Remove `navWidth` from `computeLayout`; content starts at x=0.
- `contentTop` is always `TITLEBAR_HEIGHT + TOOLBAR_ROW_HEIGHT`.
- The capture panel is computed only when the active tab is a page tab; an internal tab hides it
  but remembers its open state.
- Glass regions cover the title band, toolbar, and chat; the rail region is removed.
- The title band always renders the tab strip; the section title element and profile badge leave
  the band.

### 8. Gating for capture, permissions, find, zoom, and AI

- Capture: page tabs only; `captureManager` stays keyed by tab id. Internal tabs are never capture
  targets.
- Site permissions: prompts only for page tabs; internal pages resolve without prompting.
- Find and zoom: operate on the active view regardless of kind.
- AI tab tools: see every tab with `kind`; activation is allowed, closing/navigating/reading
  internal tabs through page tools is rejected.
- Permission bubble, omnibox overlay, and capture overlay hide when an internal tab becomes active.

## Risks / Trade-offs

- **Dev HMR through the custom scheme may not work** → First task is a spike with a deterministic
  Vite HMR host/port; fallback is dev-only virtual URLs while prod uses real `trove://`.
- **History is lost when a tab crosses the trust boundary** → Accepted and specified; the boundary
  swap keeps the tab identity but not its history. A later change can add a cross-kind swap stack.
- **CSP and origin assumptions in built pages** → Each page is validated under the `trove://`
  origin (media `media:` scheme, backend `connect-src`, `'self'` asset loads). Any leftover
  relative-path assumption is fixed in the page HTML/CSP.
- **Multiple instances duplicate page state and subscriptions** → Pages already tolerate backend
  broadcasts; each instance refreshes on activation. The library toolbar's singleton channel was
  the only known conflict and is removed.
- **Preload contract cleanup** → Removing section/toolbar channels touches `contract.ts`,
  `preload.ts`, and the UI bridge types; type checks catch stragglers.
- **Renderer recovery and capture re-targeting after a boundary swap** → Recovery must recreate the
  view for the tab's current kind; capture is disposed when the page view is replaced.
- **Regression surface is wide (menu, shortcuts, glass, overlays)** → Task order moves behavior in
  coherent slices with `pnpm test` and dev-mode manual checks after each slice.

## Migration Plan

1. Spike the scheme and dev serving; record the outcome.
2. Introduce routes and the tab kind model behind the existing UI, then flip the shell.
3. Move library controls into the page and delete the title-band channel.
4. Update session/reopen/history formats with backward-compatible parsers.
5. Remove rail UI/CSS, section IPC, preferences, and layout rail width in one commit slice.
6. Update menu, shortcuts, AI tools, and gating; run the full test suite and manual dev checks.

Rollback: the change is a normal revert. Persisted preferences lose rail fields (harmless unknown
keys) and session v3 files are ignored by older builds (they fall back to the start page), so no
data migration back is needed. Debugging uses the `development` profile only.
