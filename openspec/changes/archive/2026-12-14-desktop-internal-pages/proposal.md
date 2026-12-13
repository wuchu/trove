# Proposal

## Why

The desktop app currently runs two parallel page systems: Home-only browser tabs and singleton
"section" views selected from a persistent left navigation rail. That split leaks into layout,
IPC, persistence, capture, permissions, AI tools, and the specs — every new app surface has to be
built twice. Treating application pages as real `trove://` pages (the way Chromium treats
`chrome://`) collapses the two models into one tab model, removes the rail, and makes app
surfaces addressable, duplicable, restorable, and closable exactly like web pages.

## What Changes

- Remove the left navigation rail. The title-band tab strip becomes the sole application-level
  navigation, and the address row is always visible.
- Register `trove:` as a privileged, secure scheme served by the main process from UI build
  output. Canonical routes: `trove://start/`, `trove://library/`, `trove://tags/`,
  `trove://automations/`, `trove://settings/`.
- Make internal pages first-class tabs: one `WebContentsView` per internal tab on the trusted
  partition with the app preload. Duplicate instances, close-destroys-view, session restore,
  reopen-closed, close-others, and duplicate all behave like page tabs.
- Add a start page at `trove://start/` with a search box and shortcut icons for the other four
  routes; `Cmd+T` / the new-tab control open it.
- Resolve and suggest `trove://` routes in the omnibox; record internal visits in browsing
  history (except the start page).
- Cross the trust boundary by replacing the current tab's view in place (history resets at the
  boundary). Links from internal pages to `http(s)` open as page tabs; web content cannot
  navigate itself into `trove://`.
- Scope capture panel, permission prompts, and capture targets to page tabs. Find and zoom work
  on internal tabs too. AI tab tools may list and activate internal tabs but page-content and
  capture tools refuse them.
- Move the library's 媒体库/回收站 switch and counts into the library page and delete the
  title-band library toolbar IPC.
- Keep asynchronous work out of page lifecycle: automation schedules, media ingestion, tagging,
  thumbnails, AI processing, chat, and agent runs continue when an internal page closes.
- **BREAKING**: the rail, section IPC (`sectionActivate`, `navSetCollapsed`), `activeSection` /
  `navCollapsed` preferences, singleton section views, and the "Home destination" concept are
  removed. The browser session file moves to a version that stores internal routes alongside
  page URLs. Existing capability specs are retargeted from "sections" to "internal tabs".

## Capabilities

### New Capabilities

- `desktop-internal-pages`: the `trove://` scheme and route namespace, internal page serving,
  internal-tab trust and lifecycle, cross-boundary navigation, the start page, and the
  independence of background work from page lifecycle.

### Modified Capabilities

- `desktop-global-navigation`: the persistent rail and its destinations are replaced by the tab
  strip and `trove://` routes; rail persistence, collapse, glass, and badge requirements are
  removed.
- `desktop-app-tabs`: trusted section surfaces become first-class internal tabs (multi-instance,
  closable, restorable); singleton and keep-alive requirements are removed.
- `desktop-browser-shell`: view composition, navigation identity, lifecycle, panel gating,
  capture indicators, and gap-free presentation no longer assume a rail or a Home destination.
- `desktop-tab-strip`: the strip hosts page and internal tabs; identity, title, shortcuts,
  reopen, and context-menu rules cover `trove://` tabs.
- `desktop-omnibox`: input resolution, suggestions, history recording, and address display cover
  `trove://` routes while the security allowlist stays `http(s)`-only.
- `desktop-window-chrome`: the title band always hosts the tab strip; the address row is always
  present; section titles, library status controls, and the rail separator are removed.
- `desktop-options-console`: the four console surfaces are `trove://` pages; the settings
  in-section tabs remain; rail references are removed.
- `desktop-site-permissions`: prompts are address-bar bubbles for page tabs only; internal pages
  never queue site-permission prompts.
- `desktop-liquid-glass`: glass regions cover the title band, toolbar, and chat; the rail region
  and Home-only toolbar rules are removed.
- `desktop-automation-tasks`: the automation surface is `trove://automations/`, and its tasks
  remain backend-owned and independent of page lifecycle.
- `desktop-browser-copilot`: Copilot stays available on every tab kind, but page-content and
  capture tools refuse internal pages; tab listing and activation include internal tabs.
- `desktop-iconography`: rail navigation icons are replaced by internal-tab route icons.
- `desktop-copilot-react-island`: the shell composition no longer includes the rail or section
  surfaces.
- `desktop-app-runtime`: the flash-free reveal requirement no longer names the rail or a
  Home-only toolbar.

## Impact

- **Main process** (`packages/desktop/src`): scheme registration and protocol handler; tab runtime
  kind/route; tab state and titles; cross-boundary view swap; navigation guards; trusted sender
  set; session store v3; reopen stack; history/suggestion inputs; menu and shortcuts; layout and
  glass regions; removal of section runtime, section IPC, preferences, and library toolbar IPC.
- **UI package** (`packages/ui`): removal of the rail (components, CSS, assets); always-on tab
  strip and toolbar; internal tab identity/icon rendering; start page with shortcut icons; library
  page hosts its own view switch/counters; removed section title/profile widget; i18n keys.
- **Section pages**: loaded under the `trove://` origin (prod) with adjusted CSP assumptions;
  library page owns its controls; settings keeps its in-section tabs.
- **Persistence**: `AppPreferences` drops `activeSection`/`navCollapsed`; browser session format
  gains internal routes; omnibox history accepts `trove:` entries (start page excluded).
- **Security**: page views keep sandboxed preload-free preferences; only internal-tab views join
  the trusted IPC sender set; `trove://` is never reachable from web content.
- **Specs**: ten existing capability specs receive deltas; `desktop-global-navigation` is
  re-purposed from "rail" to "tab-strip navigation".
