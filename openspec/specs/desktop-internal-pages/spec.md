# desktop-internal-pages Specification

## Purpose

Defines the trusted `trove://` page scheme: its route namespace, application serving, trust isolation, per-tab lifecycle, cross-boundary navigation, the start page, and the independence of background work from page lifecycle.

## Requirements

### Requirement: Internal scheme and route namespace

The application SHALL register `trove:` as a privileged, standard, secure scheme served only by the application. The canonical routes SHALL be `trove://start/`, `trove://library/`, `trove://tags/`, `trove://automations/`, and `trove://settings/`. A route written without its trailing slash SHALL resolve to the canonical form. An unknown host or path SHALL render an in-app not-found state, themed to the active application theme, without any network request.

#### Scenario: Open a canonical route

- **WHEN** the user navigates to `trove://library/`
- **THEN** an internal page tab showing the media library SHALL open
- **AND** the address field SHALL show `trove://library/`

#### Scenario: Alias without trailing slash

- **WHEN** the user enters `trove://library` and confirms
- **THEN** the application SHALL treat it as `trove://library/`
- **AND** the address field SHALL show the canonical form

#### Scenario: Unknown route

- **WHEN** the user enters `trove://does-not-exist/`
- **THEN** the application SHALL show an in-app not-found state with a link back to `trove://start/`
- **AND** it SHALL NOT issue a network request or a web search

#### Scenario: Not-found page follows the theme

- **WHEN** the user opens an unknown `trove://` route while the light theme is active
- **THEN** the not-found page SHALL render a light background with dark text
- **AND** in the dark theme it SHALL render a dark background with light text

### Requirement: Internal pages are first-class tabs

Every internal page SHALL open as an ordinary tab backed by its own content view. The application SHALL allow multiple tabs for the same route, SHALL include internal tabs in ordering, activation, closing, duplication, reopen-closed-tab, and session restoration exactly like page tabs, and SHALL destroy an internal tab's view when the tab closes.

#### Scenario: Open a second instance

- **WHEN** a `trove://library/` tab is open and the user opens `trove://library/` again
- **THEN** a second `trove://library/` tab SHALL be created
- **AND** both tabs SHALL keep independent view state

#### Scenario: Close an internal tab

- **WHEN** the user closes an internal tab
- **THEN** its content view SHALL be destroyed
- **AND** reopening the route SHALL create and load a fresh view
- **AND** backend work SHALL continue as defined by background independence

#### Scenario: Session restore

- **WHEN** the application restarts with internal tabs open
- **THEN** those tabs SHALL be restored in their strip order with their canonical routes
- **AND** the previously active tab SHALL be active again

#### Scenario: New tab opens the start page

- **WHEN** the user activates the new-tab control or the new-tab shortcut
- **THEN** a tab showing `trove://start/` SHALL open and become active

### Requirement: Internal tab trust model

Internal tabs SHALL use the trusted application partition and the app-approved preload. Page tabs SHALL keep sandboxed, preload-free web preferences. Trusted application IPC SHALL be accepted only from the chrome surface, the capture surface, and internal tab views. Internal tabs SHALL NOT be capture targets or page-content tool targets.

#### Scenario: Page content requests privileged access

- **WHEN** a page tab attempts to call a trusted application IPC method
- **THEN** the call SHALL be rejected

#### Scenario: Internal page uses the bridge

- **WHEN** an internal tab calls the typed desktop bridge
- **THEN** the call SHALL be accepted as a trusted sender

#### Scenario: Web content targets an internal route

- **WHEN** web content in a page tab navigates to a `trove://` address
- **THEN** the page view SHALL NOT load the internal page
- **AND** the application SHALL open that route in a new internal tab

### Requirement: Cross-boundary navigation

Navigating a tab across the page/internal boundary SHALL replace that tab's content view in place while keeping the tab identity, and SHALL reset that tab's navigation history at the boundary. Navigation between two internal routes SHALL be ordinary same-view navigation with working history.

#### Scenario: Page tab navigates to an internal route

- **WHEN** the user submits `trove://tags/` from a page tab's address field
- **THEN** that tab SHALL become an internal tab showing `trove://tags/`
- **AND** the tab's back and forward controls SHALL be unavailable until the internal page navigates

#### Scenario: Internal tab navigates to a web URL

- **WHEN** the user submits an `http(s)` address from an internal tab
- **THEN** that tab SHALL become a page tab showing that address
- **AND** the address field SHALL show the committed URL

#### Scenario: Internal-to-internal navigation

- **WHEN** the user follows a `trove://` link from one internal page to another
- **THEN** the same view SHALL navigate
- **AND** back and forward SHALL traverse the internal navigation history

#### Scenario: Internal page links to the web

- **WHEN** the user activates an `http(s)` link inside an internal page
- **THEN** the target SHALL open as a new page tab
- **AND** the internal view SHALL NOT render web content

### Requirement: Start page

`trove://start/` SHALL be the default new-tab page and SHALL provide address/search entry plus shortcut controls for the other canonical routes. Activating a shortcut SHALL open that route in a new internal tab. Submitting an address or search from the start page SHALL replace the start tab's view with a page tab view in place. Start-page visits SHALL NOT be recorded in browsing history.

#### Scenario: Shortcut icons

- **WHEN** the start page shows its shortcut controls
- **THEN** it SHALL offer entries for the media library, tags, automations, and settings routes
- **AND** activating one SHALL open that route in a new internal tab

#### Scenario: Search from the start page

- **WHEN** the user submits a search phrase on the start page
- **THEN** the start tab SHALL become a page tab showing the configured engine's results
- **AND** no extra tab SHALL be created

#### Scenario: Start page excluded from history

- **WHEN** a start-page tab commits its load
- **THEN** the application SHALL NOT record `trove://start/` in browsing history

### Requirement: Background work independence

Closing, reloading, or navigating an internal page SHALL NOT cancel backend-owned work: automation schedules and runs, media ingestion, tagging, thumbnail generation, AI processing, chat histories, and agent runs. Work bound to a page tab, such as a capture session, SHALL stop only with that page tab.

#### Scenario: Close the automations page mid-run

- **WHEN** the user closes a `trove://automations/` tab while a scheduled task is running
- **THEN** the run and its schedule SHALL continue
- **AND** reopening the page SHALL show the run's current status

#### Scenario: Close the library during ingestion

- **WHEN** the user closes a `trove://library/` tab while media is being ingested or classified
- **THEN** ingestion, classification, and thumbnail generation SHALL continue
- **AND** reopening the library SHALL show current progress and results

#### Scenario: Page tab capture stops with its tab

- **WHEN** a page tab with an active capture session is closed
- **THEN** that capture session SHALL stop
- **AND** captures bound to other tabs SHALL NOT be affected

### Requirement: Internal page reload and failure

Reloading an internal tab SHALL reload its current route in place without losing it. A failed internal page load SHALL show a retry state that reloads the same route, painted with the active application theme.

#### Scenario: Reload keeps the route

- **WHEN** the user reloads an internal tab
- **THEN** the page SHALL reload the same canonical route
- **AND** the address field SHALL keep showing that route

#### Scenario: Load failure offers retry

- **WHEN** an internal page fails to load
- **THEN** the tab SHALL show a retry state
- **AND** activating retry SHALL reload the same route

#### Scenario: Failure page follows the theme

- **WHEN** a load-failure retry state is shown while the theme changes
- **THEN** the failure page background and text SHALL match the newly resolved theme
