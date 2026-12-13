# Tasks

## 1. Scheme spike and serving

- [x] 1.1 Register `trove` as a privileged scheme before app-ready and install a `protocol.handle` on the `persist:ui` session that maps `trove://<route>/` and asset paths to the UI build; verify a packaged-style page loads under the `trove://` origin with its CSP intact and no path escapes the UI directory
- [x] 1.2 Spike the dev path: proxy the handler to the Vite dev server with a deterministic HMR host/port; if HMR cannot work through the custom origin, implement the design's dev fallback; record the outcome in the PR and verify `pnpm dev` renders an internal page with working styles and scripts
- [x] 1.3 Add unit tests for route/asset mapping, path-traversal rejection, and unknown-host handling; verify with `pnpm test`

## 2. Routes and tab kind model

- [x] 2.1 Replace the section definition table with an internal route registry (host, localized title key, entry file, icon) plus a canonical-route parser; verify canonicalization and unknown-route tests pass
- [x] 2.2 Extend the tab runtime with `kind` and `route`, create internal tabs as per-tab trusted views, and publish `kind`, route URL, and localized title in the tab state; verify tab-state unit tests pass
- [x] 2.3 Remove the destination guards from tab verbs (activate, close, duplicate, reopen, close-others, jump-to-number, cycle) so both kinds behave identically; verify tab-model and menu-handler tests pass and a manual duplicate/close/reopen round trip works
- [x] 2.4 Make renderer recovery recreate the view with the tab's kind preferences; verify with a forced renderer crash in dev and the recovery log

## 3. Cross-boundary navigation and guards

- [x] 3.1 Intercept `trove://` submissions in the trusted navigate path and swap the current tab's view in place (keep tab id and position, clear history); verify page→internal and internal→page swap tests pass
- [x] 3.2 Add navigation guards: page views map `trove://` targets to a new internal tab, internal views open `http(s)` links as page tabs, and only trusted paths can create internal tabs; verify guard unit tests and a manual click-through in dev
- [x] 3.3 Add every live internal-tab view to the trusted IPC sender set and remove the section-view trust list; verify an internal page's bridge call succeeds and a page-tab bridge call is rejected

## 4. Start page and entry points

- [x] 4.1 Build the `trove://start/` page in the UI package with address/search entry and shortcut controls for the four routes; verify in dev that search navigates the tab and each shortcut opens its route
- [x] 4.2 Make the new-tab control and `Cmd+T` open `trove://start/`, and add menu entries that open each route in a new internal tab; verify all five menu shortcuts and the new-tab control in dev

## 5. Session, reopen, and history

- [x] 5.1 Move the browser session file to an ordered tab-descriptor format that stores internal routes, keep v2 files loading as page-only, and fall back to one start tab when empty; verify parser/serializer tests including v2 input
- [x] 5.2 Store reopen entries as tab descriptors so closed internal tabs reopen; verify reopen tests
- [x] 5.3 Resolve and suggest `trove://` routes in the omnibox, record internal visits except `trove://start/`, and render canonical/blurred internal URLs; verify omnibox and history tests

## 6. Shell UI without the rail

- [x] 6.1 Remove the rail component, its styles, i18n labels, and collapse handling, and always render the tab strip and toolbar; verify the dev window has no rail, no layout gap, and drag/resize still work
- [x] 6.2 Render internal tabs with their route icon and localized title and skip favicon fetching for them; verify identity helper tests and the strip in dev
- [x] 6.3 Derive the window/document title from the active tab, remove the section title and profile badge from the band, and drop the library toolbar widget from the shell; verify in dev across a page tab and each internal route

## 7. Layout and glass

- [x] 7.1 Remove the rail width and destination-specific content top from the layout, gate the capture panel on page tabs, and update layout tests to the constant content rectangle
- [x] 7.2 Update glass regions to the title band, toolbar, and chat with no rail region; verify on a glass-capable macOS run (or document the opaque fallback check)

## 8. Capture, permissions, and AI gating

- [x] 8.1 Gate the capture panel, capture toggle, permission bubble/badge, and capture targets on page tabs while keeping find and zoom available on internal tabs; verify with unit tests and a manual page/internal switch
- [x] 8.2 Extend AI tab listings with the tab kind, allow activation of internal tabs, and reject closing, navigating, or reading them through page tools; verify tab-tool tests

## 9. Page-owned library controls

- [x] 9.1 Move the media library's 媒体库/回收站 switch, counts, trash size, and VFS state into the library page; verify the page in dev with two instances open
- [x] 9.2 Delete the `libraryToolbar*` IPC channels, bridge typings, and main-process plumbing; verify `pnpm lint` and a grep shows no remaining references

## 10. Cleanup and integration verification

- [x] 10.1 Remove `sectionActivate`, `navSetCollapsed`, section state broadcasts, and the `activeSection`/`navCollapsed` preferences, keeping unknown stored keys harmless; verify typecheck, lint, and a launch with an old preferences file
- [x] 10.2 Run the full verification pass (`pnpm lint`, `pnpm test`, `pnpm build`) and a dev matrix: start page, each route, duplicate/close/restore, page↔internal swap, capture on a page tab, AI tab listing, session restart; record results in the PR
- [x] 10.3 Update `README.md` / `ARCHITECTURE.md` wherever they describe the rail or section views; verify with a grep that no rail/section navigation wording remains

## Workflow follow-up

- Run `openspec archive` (or the OpenSpec archive skill) after review; the delta is expected to remove rail requirements and retarget section requirements as written.
- After archive, confirm the main specs' Purposes for the retargeted capabilities no longer describe a navigation rail.
