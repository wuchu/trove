# desktop-global-navigation Specification

## Purpose
The desktop application uses the title-band tab strip as its single application-level navigation.
Web pages and trusted `trove://` internal pages (start, 媒体库, 标签, 自动任务, 设置) share one tab
model; tab order and the active tab persist across restarts.

## Requirements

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
