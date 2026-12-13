# Spec Delta

## REMOVED Requirements

### Requirement: Trusted application sections

**Reason**: Trusted application surfaces are no longer singleton section views outside the tab model; they are ordinary internal page tabs.
**Migration**: Open `trove://library/`, `trove://tags/`, `trove://automations/`, or `trove://settings/` as tabs, as defined by `desktop-internal-pages`.

### Requirement: Singleton sections

**Reason**: Multiple tabs of the same internal route are allowed and each has its own view.
**Migration**: Duplicate or reopen a route like any web page; there is no singleton constraint.

### Requirement: Section navigation behavior

**Reason**: Internal pages participate in the tab strip and the address bar instead of hiding them.
**Migration**: Use normal tab and address-bar navigation; `trove://` routes appear in the strip and the address field.

### Requirement: Section lifecycle and protection

**Reason**: Closing an internal tab destroys its view, and AI tab tools now see internal tabs.
**Migration**: Reopening recreates the page; backend work continues independently as defined by `desktop-internal-pages`.

### Requirement: Section restoration

**Reason**: Internal tabs restore through the browser session alongside page tabs.
**Migration**: Persist `trove://` routes in the session; no on-demand section recreation state is needed.

## MODIFIED Requirements

### Requirement: Section isolation and IPC

Internal page tabs SHALL be trusted surfaces but SHALL remain isolated from web page content. Only the chrome surface, the capture surface, and internal tab views SHALL receive trusted IPC and application broadcasts.

#### Scenario: Trusted section IPC

- **WHEN** an internal tab calls an exposed application IPC method
- **THEN** the main process SHALL validate the sender as the chrome surface, the capture surface, or an internal tab view

#### Scenario: Web page attempts app access

- **WHEN** untrusted page content attempts to use an app-only IPC method
- **THEN** the call SHALL be rejected

#### Scenario: Broadcast delivery

- **WHEN** the backend or capture state changes
- **THEN** section views that need live data SHALL receive the documented broadcast channels
- **AND** every open instance of a page that needs the data SHALL receive it

### Requirement: Merged settings section

The settings page SHALL render a UI-owned settings surface at `trove://settings/` that combines AI settings and desktop settings. The tab strip SHALL be the sole application navigation, and the page SHALL NOT offer redundant entry buttons for 媒体库 / AI 设置.

#### Scenario: AI settings present

- **WHEN** the user opens `trove://settings/`
- **THEN** the AI settings (providers, assistant, tools, skills) SHALL be available on the page

#### Scenario: Desktop controls present

- **WHEN** the user opens `trove://settings/`
- **THEN** the desktop controls (session/profile selection, clear shared login, launch-at-login, backend restart) SHALL be available on the same page

#### Scenario: No console navigation

- **WHEN** the settings page renders
- **THEN** it SHALL NOT render a left navigation rail or console section tabs outside its in-page configuration tabs
- **AND** the tab strip SHALL be the sole application navigation

#### Scenario: Theme control

- **WHEN** the user changes the console theme on the settings page
- **THEN** the selected `auto`, `light`, or `dark` mode SHALL be persisted locally
- **AND** the other internal pages SHALL apply the same mode

### Requirement: Masonry media library section

The media library page SHALL render the UI-owned masonry media library surface with the uniform page inset and SHALL own its active/trash switch, item counts, and connection state inside the page.

#### Scenario: Render the masonry library

- **WHEN** the user opens `trove://library/`
- **THEN** media SHALL be presented in the masonry/waterfall grid
- **AND** the page SHALL fill the content region inside the 6px inset without a console shell

#### Scenario: Library controls live in the page

- **WHEN** the media library page renders
- **THEN** the 媒体库 / 回收站 switch, item total, trash size, and VFS connection state SHALL be rendered inside the page
- **AND** switching to 回收站 SHALL NOT navigate away or depend on the title band

#### Scenario: Backend unavailable

- **WHEN** the media library page opens and the backend is unavailable
- **THEN** the page SHALL show an in-app disconnected state with a retry action
- **AND** it SHALL NOT spawn a second window or fall back to a legacy console bundle
