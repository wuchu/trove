# Spec Delta

## MODIFIED Requirements

### Requirement: Global copilot chat panel

The desktop application SHALL provide a global copilot chat surface as the sole right-side Chat surface, presented in a dedicated chat sidecar window in windowed mode and a docked right column when the main window is fullscreen or has insufficient space beside it. The surface SHALL be available regardless of the active tab's kind, SHALL be collapsible through a fixed top-right control, and SHALL NOT contain secondary 捕获/下载/设置 sections.

#### Scenario: Chat across destinations

- **WHEN** the user switches between page tabs or internal tabs
- **THEN** the copilot chat history and composer SHALL remain available
- **AND** the application SHALL NOT show a dedicated Agent tab or sidebar secondary sections

#### Scenario: Chat without a page

- **WHEN** no page is loaded or an internal page is active
- **THEN** the copilot surface SHALL remain usable for typing and reading history

#### Scenario: Collapse chat

- **WHEN** the user activates the Chat toggle in the fixed top-right control while any tab is active
- **THEN** a floating chat SHALL be hidden, or a docked chat SHALL collapse, and the conversation SHALL remain persisted
- **AND** expanding it SHALL restore the conversation
- **AND** the active tab's content width SHALL change only in the docked presentation

#### Scenario: Empty conversation

- **WHEN** the active conversation has no messages
- **THEN** the surface SHALL show a welcome/empty state with concise guidance or starter prompts
- **AND** the composer SHALL remain available

### Requirement: Active-tab browser tools

Copilot browser and media tools SHALL operate on the active page tab by default and MAY accept an explicit page-tab ID. Internal tabs SHALL NOT be valid page-content or capture targets.

#### Scenario: Observe the active page tab

- **WHEN** the assistant calls observe without a tab ID and a page tab is active
- **THEN** it SHALL read that page tab's URL, title, DOM, media, network entries, and optional screenshot

#### Scenario: A non-Home section is active

- **WHEN** an internal tab is active and the assistant calls a page-content or capture tool without a tab ID
- **THEN** the tool SHALL target the last active page tab or return a structured request for the user to choose
- **AND** it SHALL NOT read, navigate, or capture the internal page

#### Scenario: Operate a specific tab

- **WHEN** the assistant supplies a valid page-tab ID
- **THEN** navigation, scroll, wait, observe, history, and media tools SHALL target that tab
- **AND** the assistant SHALL switch to it when user-visible interaction is required

### Requirement: Tab control and ownership

The application SHALL let the assistant list tabs, open a new page tab, and activate any tab, and SHALL let it close only tabs it owns. Internal tabs SHALL be listed and activatable but SHALL NOT be closable by AI tools and SHALL NOT be page-content targets. User-owned tabs SHALL be protected from silent closure.

#### Scenario: List page tabs

- **WHEN** the assistant asks for the tab list
- **THEN** it SHALL receive every open tab with ID, title, URL, kind, loading/error state, active flag, and owner

#### Scenario: Open and activate

- **WHEN** the assistant opens a tab for a URL
- **THEN** a new page tab SHALL be created and activated
- **AND** the tab SHALL be marked as AI-owned unless the user later claims it

#### Scenario: Section view protection

- **WHEN** the assistant requests tab operations while an internal tab exists
- **THEN** activating the internal tab SHALL be allowed
- **AND** closing it, navigating it, or reading its content SHALL NOT be allowed through AI tools

#### Scenario: Close a user-owned tab

- **WHEN** the assistant requests closing a user-owned page tab
- **THEN** the application SHALL require explicit user confirmation
- **AND** the tab SHALL remain open if confirmation is denied

### Requirement: Tab context awareness

The copilot SHALL know the current tab list, active tab, and when the active tab is an internal page, and SHALL be told when the user changes the active tab.

#### Scenario: User switches page tabs

- **WHEN** the user activates a different page tab during a conversation
- **THEN** subsequent tool calls without a tab ID SHALL use the new active page tab
- **AND** the conversation SHALL include a compact tab-context update

#### Scenario: User switches to a section

- **WHEN** the user activates an internal tab during a conversation
- **THEN** the chat context SHALL identify the internal tab as active and the last active page tab as the AI page target
- **AND** AI page tools SHALL continue to operate only on page tabs

#### Scenario: Ambiguous multi-tab request

- **WHEN** the user refers to another tab by title or URL
- **THEN** the assistant SHALL resolve it through the tab list or ask the user to choose
