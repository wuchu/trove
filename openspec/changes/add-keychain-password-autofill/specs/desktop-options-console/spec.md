# Spec Delta

## MODIFIED Requirements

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
