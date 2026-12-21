# desktop-options-console Specification

## Purpose

Defines the desktop console implemented entirely in the `ui` workspace package — its section composition, typed desktop bridge data access, live backend updates, theme modes, and media actions.

## Requirements

### Requirement: Desktop-owned console source

The desktop console SHALL be implemented entirely in the `ui` workspace package. The desktop host SHALL load only HTML and assets emitted by the `ui` build for internal pages, served through the application's `trove://` scheme.

#### Scenario: Console sources live in the UI package

- **WHEN** developers inspect `packages/ui/src/`
- **THEN** it SHALL contain the media library, tag governance, media storage settings, automation task, and settings sources used by internal pages

#### Scenario: Desktop loads only UI build output

- **WHEN** the desktop main process serves or opens `trove://library/`, `trove://tags/`, `trove://automations/`, or `trove://settings/`
- **THEN** it SHALL serve an HTML document emitted by the `ui` package
- **AND** it SHALL NOT register or navigate to an `options://` URL

### Requirement: Console section composition

The desktop console SHALL be divided into four internal pages at `trove://library/`, `trove://tags/`, `trove://automations/`, and `trove://settings/`. Each page SHALL fill the content region and SHALL NOT render its own application navigation.

#### Scenario: Media library section

- **WHEN** the user opens `trove://library/`
- **THEN** the page SHALL render the virtualized masonry media library with its active and trash views
- **AND** it SHALL support search, tag filtering, selection, and media detail

#### Scenario: Tags section

- **WHEN** the user opens `trove://tags/`
- **THEN** the page SHALL render the system tags and the AI tag vocabulary
- **AND** it SHALL allow refreshing, pinning, renaming, merging, and deleting vocabulary tags

#### Scenario: Automations section

- **WHEN** the user opens `trove://automations/`
- **THEN** the page SHALL render the standard automation task list, including seeded 自动打标签 and 自动重命名 tasks
- **AND** it SHALL provide the create, run, open-conversation, edit, enable, and delete controls for every task

#### Scenario: Settings section

- **WHEN** the user opens `trove://settings/`
- **THEN** the page SHALL render the AI settings, appearance, workspace, media storage directory, advanced diagnostics, video capture, media index maintenance, and desktop controls
- **AND** the tab strip SHALL remain the sole application navigation

#### Scenario: No tasks destination

- **WHEN** the console renders
- **THEN** it SHALL NOT provide a 任务 page or any archive configuration surface
- **AND** archive configuration SHALL NOT appear as a task card elsewhere

#### Scenario: No duplicate console navigation

- **WHEN** any console page renders
- **THEN** it SHALL NOT render the legacy Options console left navigation or section tabs outside its in-page configuration tabs

### Requirement: Typed desktop bridge data access

Console code SHALL read and write data through the typed `window.desktop` bridge. It SHALL NOT use `chrome.runtime`, `chrome.storage`, `chrome.downloads`, or Electron APIs directly.

#### Scenario: Load configuration and collections
- **WHEN** a console section initializes
- **THEN** it SHALL call `window.desktop.backendRequest` for configuration, tags, media, workspace, and Ollama data
- **AND** it SHALL unwrap the backend response into typed values or throw a user-visible error

#### Scenario: Persist a setting
- **WHEN** the user changes a supported setting
- **THEN** the section SHALL persist it through `window.desktop.backendRequest`
- **AND** on failure it SHALL show an error and keep the previous value visible
- **AND** it SHALL NOT present the failed value as saved

#### Scenario: Storage-backed preferences
- **WHEN** the console stores a local preference such as theme mode or recent searches
- **THEN** it SHALL use browser `localStorage`
- **AND** it SHALL tolerate unavailable or full storage without breaking the page

#### Scenario: Downloads
- **WHEN** the console downloads or exports media
- **THEN** it SHALL use the desktop download bridge or backend file URLs
- **AND** it SHALL NOT call `chrome.downloads`

### Requirement: Live backend updates

Console pages SHALL keep their displayed state current by subscribing to desktop backend events and by refreshing when their tab becomes active again.

#### Scenario: Automation updates

- **WHEN** the main process broadcasts an automation list update
- **THEN** the automations page SHALL update its task rows and last-run status without a document reload

#### Scenario: Tag updates

- **WHEN** the backend emits `tags:updated`
- **THEN** the tags and media library pages SHALL refresh the tag vocabulary they display

#### Scenario: Media changes

- **WHEN** the backend emits `file:captured`, `file:trashed`, `file:restored`, `file:purged`, or a trash event
- **THEN** the media library page SHALL schedule a debounced reload of the active view

#### Scenario: Reactivated section

- **WHEN** an internal page becomes active after being hidden
- **THEN** it SHALL refresh the data it owns
- **AND** it SHALL NOT rely on React state shared with another page instance

#### Scenario: Multiple instances

- **WHEN** two instances of the same internal page are open
- **THEN** each instance SHALL keep its own view state
- **AND** both SHALL reflect backend broadcasts

#### Scenario: Backend unavailable

- **WHEN** the backend is not connected
- **THEN** a console page SHALL show an explicit unavailable or disconnected state with a retry action
- **AND** it SHALL NOT present previously loaded rows as current

### Requirement: Console theme modes

The desktop console SHALL support `system`, `light`, and `dark` theme modes, persisted locally and shared across all desktop surfaces.

#### Scenario: Persist the selected mode

- **WHEN** the user selects a theme mode in `trove://settings/`
- **THEN** the mode SHALL be stored under one desktop theme key in `localStorage`
- **AND** every internal page, the shell, capture panel, omnibox overlay, and chat SHALL apply the same mode
- **AND** the settings page SHALL offer 跟随系统, 亮色, and 暗色

#### Scenario: Migrate the legacy mode

- **WHEN** the stored mode is the legacy `auto` value
- **THEN** the console SHALL resolve and display it as `system`
- **AND** a subsequent change SHALL persist the new mode value

#### Scenario: Follow the system in system mode

- **WHEN** the saved mode is `system`
- **THEN** each console page SHALL follow `prefers-color-scheme`
- **AND** it SHALL update immediately when the system theme changes

#### Scenario: Apply theme to Ant Design and page styles

- **WHEN** a console page renders in light or dark mode
- **THEN** it SHALL receive the matching Ant Design algorithm and palette from the shared desktop theme provider
- **AND** it SHALL set a matching `data-theme` value and `color-scheme` on the document
- **AND** its CSS SHALL resolve from the shared semantic variables rather than a console-private palette

#### Scenario: All desktop surfaces share the mode

- **WHEN** the console is in light or dark mode
- **THEN** the shell, capture panel, omnibox overlay, and chat SHALL apply the same resolved mode
- **AND** the console SHALL NOT assume a fixed dark chrome

### Requirement: Console media actions

The console media library SHALL perform media management through the typed desktop bridge and the existing backend RPC surface.

#### Scenario: Trash and restore
- **WHEN** the user deletes, restores, purges, or empties media
- **THEN** the library SHALL call the corresponding backend RPC method
- **AND** it SHALL refresh the affected view after success

#### Scenario: Download and export
- **WHEN** the user downloads an item or exports a selection
- **THEN** the library SHALL use the desktop download bridge and backend file URLs
- **AND** export archive generation SHALL remain available for multi-item selections

#### Scenario: Requeue AI work
- **WHEN** the user requeues classification or renaming for an item or a selection
- **THEN** the library SHALL call the corresponding backend scheduler RPC method

### Requirement: Settings configuration tabs

The settings page SHALL organize its configuration surfaces into an in-section tab bar instead of a single scrolling card stack. The tab bar SHALL contain five tabs — 通用, AI, 捕获, 存储与数据, and 诊断 — and SHALL select 通用 by default. Each existing configuration surface SHALL appear in exactly one tab:

- 通用: desktop controls (session, launch at login, search engine, history, backend), the 站点权限 stored-permission card, the macOS Keychain login autofill card, and appearance/theme.
- AI: an inner sub-tab bar described below; no AI card SHALL render outside it.
- 捕获: video capture settings and advanced video capture settings.
- 存储与数据: data/profile information, workspace summary, storage workspace path, and media index maintenance.
- 诊断: service status.

The AI tab SHALL provide four sub-tabs — 提供商, 助手, 工具, and 技能 — and SHALL select 提供商 by default. Each AI surface SHALL appear in exactly one sub-tab:

- 提供商: AI provider list, provider form, default/test/delete actions.
- 助手: chat personality and AI working directory (including the AGENTS.md hint).
- 工具: the preset tool catalog grouped by category with per-tool enable switches and a restore-all action.
- 技能: the skill catalog, diagnostics, import, delete, and per-skill enable switches.

The AI tab SHALL NOT expose an Ollama endpoint, vision model, output language, or chat concurrency control. Those values SHALL be derived from the provider and model of the automation task that invokes media processing.

Both tab bars SHALL be in-section organization mechanisms and SHALL NOT introduce section-level navigation. 工具 SHALL NOT be an internal page route. Inactive tabs and sub-tabs SHALL NOT render their contents until first selected, and a previously visited tab or sub-tab SHALL remain mounted across switches so unsaved drafts and form state are preserved. Both bars SHALL expose stable test identifiers for the bar, each tab, and each pane.

#### Scenario: Default tab on entry

- **WHEN** the user opens `trove://settings/`
- **THEN** 通用 SHALL be the selected tab
- **AND** the 桌面 and 外观 cards SHALL be visible
- **AND** no other tab's cards SHALL be visible

#### Scenario: Switch between configuration tabs

- **WHEN** the user selects the AI tab
- **THEN** the 提供商 sub-tab SHALL be selected
- **AND** the provider card SHALL be visible
- **AND** the previously visible 通用 cards SHALL be hidden

#### Scenario: AI sub-tab mapping

- **WHEN** the user selects 助手, 工具, or 技能
- **THEN** 助手 SHALL show the personality and working-directory cards
- **AND** 工具 SHALL show the tool catalog cards
- **AND** 技能 SHALL show the skill catalog, diagnostics, and import controls

#### Scenario: No Ollama visual sub-tab

- **WHEN** the AI tab is rendered
- **THEN** the sub-tab bar SHALL NOT include an Ollama 视觉 entry
- **AND** no Ollama endpoint, vision model, output language, chat concurrency, health, or model-refresh control SHALL be rendered

#### Scenario: Drafts survive tab switches

- **WHEN** the user edits an unsaved draft in one tab or AI sub-tab and switches away and back
- **THEN** the draft value SHALL remain in the form
- **AND** the pane SHALL NOT have been remounted or reset

#### Scenario: Global navigation remains unchanged

- **WHEN** the settings tabs are rendered
- **THEN** the tab strip SHALL remain the only application navigation
- **AND** activating a settings tab or AI sub-tab SHALL NOT change the active browser tab

#### Scenario: Inactive tabs defer rendering

- **WHEN** `trove://settings/` is opened and only 通用 has been visited
- **THEN** AI, 捕获, 存储与数据, and 诊断 tab contents SHALL NOT render or fetch
- **AND** selecting a tab for the first time SHALL render its contents
- **AND** unvisited AI sub-tabs SHALL NOT render or fetch until selected

#### Scenario: Site permission card in 通用

- **WHEN** the user views the 通用 tab
- **THEN** the 站点权限 card SHALL list the stored decisions for the active profile with origin, permission, and decision
- **AND** each entry SHALL offer a revoke action
- **AND** the card SHALL offer a clear-all action

#### Scenario: Keychain autofill card in 通用

- **WHEN** the user views the 通用 tab
- **THEN** the Keychain autofill card SHALL expose an enable switch for reading login credentials from the macOS Keychain
- **AND** the switch SHALL default to off
- **AND** enabling it SHALL take effect without restarting the application
