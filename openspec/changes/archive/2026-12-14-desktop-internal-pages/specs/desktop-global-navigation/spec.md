# Spec Delta

## REMOVED Requirements

### Requirement: Global navigation rail

**Reason**: The persistent left rail is removed; the tab strip is now the sole application-level navigation and every former destination is a `trove://` tab.
**Migration**: Open a destination by navigating to its `trove://` route, choosing it from the menu, or using the start page shortcut. Duplicate instances are allowed.

### Requirement: Home owns the browser

**Reason**: There is no separate Home destination; page tabs and internal tabs share one strip, and browser chrome is shown for every tab.
**Migration**: Use page tabs for web browsing and internal tabs for application pages. The capture panel remains page-tab-only.

### Requirement: Section destinations render trusted surfaces

**Reason**: Trusted surfaces are now internal page tabs created on demand, not singleton section views beside a rail.
**Migration**: Navigate to `trove://library/`, `trove://tags/`, `trove://automations/`, or `trove://settings/`.

### Requirement: Headerless section pages

**Reason**: Application pages no longer sit under a destination title in the title band; the band hosts only the tab strip, so pages own their own controls and titles.
**Migration**: The media library renders its view switch and counts inside the page; other pages already own their controls.

### Requirement: Navigation state persistence

**Reason**: There is no active destination or rail-collapsed state to persist; the browser session restores tabs, their order, and the active tab.
**Migration**: Restore internal tabs from the browser session as defined by `desktop-internal-pages`.

### Requirement: Glass navigation rail surface

**Reason**: The rail is removed, so there is no rail glass region.
**Migration**: Glass covers the title band, toolbar, and chat only as defined by `desktop-liquid-glass`.

### Requirement: Borderless rail collapse toggle

**Reason**: The rail and its collapse control are removed.
**Migration**: None; the rail no longer exists.

### Requirement: Rail destination keyboard shortcuts

**Reason**: Shifted number shortcuts no longer select rail destinations.
**Migration**: The menu shortcut for each internal route opens that route in a new internal tab; unshifted numbers continue to jump between tabs.

### Requirement: Home remains the browser destination

**Reason**: Home is no longer a destination; the tab strip always hosts both page and internal tabs.
**Migration**: Activating any tab shows its own browser chrome and content; leaving an internal tab no longer hides the strip.

## MODIFIED Requirements

### Requirement: Uniform section page inset

Every internal page SHALL inset its content by a uniform 6px from the content region edges while continuing to fill the content region. Padding inside cards, search rows, and other controls SHALL remain governed by those controls.

#### Scenario: Consistent inset across sections

- **WHEN** any of `trove://library/`, `trove://tags/`, `trove://automations/`, or `trove://settings/` is active
- **THEN** the page content SHALL be inset 6px from the top, right, bottom, and left content edges
- **AND** the first row of cards or controls SHALL align on that inset

#### Scenario: Media library fills the inset region

- **WHEN** the media library page renders
- **THEN** the masonry library surface SHALL fill the content region inside the 6px inset
- **AND** search, filtering, selection, and the media grid SHALL continue to work

## ADDED Requirements

### Requirement: Tab strip is the sole application navigation

The desktop application SHALL use the title-band tab strip as its only application-level navigation. There SHALL be no persistent left navigation rail, and every application surface SHALL be reachable as a tab.

#### Scenario: Launch without a rail

- **WHEN** the application starts
- **THEN** the window SHALL show the title band with the tab strip and the address row
- **AND** no left navigation rail SHALL be rendered
- **AND** content SHALL occupy the full width to the left of the chat column

#### Scenario: All surfaces are tabs

- **WHEN** the user opens a web page or an internal route
- **THEN** it SHALL appear as a tab in the same strip
- **AND** no separate destination selection control SHALL exist

### Requirement: Internal page entry points

The application SHALL let the user open internal routes from the address field, from the start page, and from the application menu. A menu entry for a route SHALL open it in a new internal tab.

#### Scenario: Menu entry opens a new tab

- **WHEN** the user chooses an internal route from the application menu while any tab is active
- **THEN** that route SHALL open in a new internal tab next to the active tab
- **AND** it SHALL become active

#### Scenario: Address field opens in the current tab

- **WHEN** the user submits an internal route from the address field
- **THEN** the current tab SHALL navigate to that route as defined by `desktop-internal-pages`

### Requirement: Navigation state persistence without a rail

The tab strip's tab order and active tab SHALL persist across restarts through the browser session. The application SHALL NOT persist a rail-collapsed state or an active-destination preference.

#### Scenario: Restart restores the active tab

- **WHEN** the application restarts
- **THEN** the restored tabs SHALL return in their saved order
- **AND** the previously active tab SHALL be active again

#### Scenario: Invalid session falls back to the start page

- **WHEN** no restorable session exists
- **THEN** the application SHALL open a single `trove://start/` tab
