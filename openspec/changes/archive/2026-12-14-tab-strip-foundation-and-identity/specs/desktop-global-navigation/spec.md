# Spec Delta

## ADDED Requirements

### Requirement: Rail destination keyboard shortcuts

The navigation rail destinations SHALL be reachable from the keyboard with shifted number
shortcuts, one per destination in rail order, so that unshifted number keys remain available to the
page-tab strip.

#### Scenario: Select a destination by keyboard

- **WHEN** the user presses the shortcut for the 媒体库 destination
- **THEN** 媒体库 SHALL become the active destination
- **AND** the previously active destination's view SHALL be detached, not destroyed

#### Scenario: Shortcut from a web page

- **WHEN** a web page holds keyboard focus and the user presses a destination shortcut
- **THEN** the application SHALL switch destinations before the page consumes the key
- **AND** the shortcut SHALL NOT be typed into the page

#### Scenario: Number keys are not destinations

- **WHEN** the user presses an unshifted number shortcut
- **THEN** no rail destination SHALL change
- **AND** the page-tab strip SHALL handle the key according to its tab-position rule

### Requirement: Home remains the browser destination

Keyboard selection of 首页 SHALL keep behaving as the browser destination: page tabs and the
address bar SHALL be restored without reloading, and non-Home destinations SHALL keep hiding the
tab strip.

#### Scenario: Return to Home by keyboard

- **WHEN** the user selects the 首页 destination with its shortcut
- **THEN** the open page tabs and the active page SHALL be preserved without reloading
- **AND** the tab strip and address bar SHALL be shown

#### Scenario: Leave Home by keyboard

- **WHEN** the user selects a non-Home destination with its shortcut
- **THEN** the tab strip, address bar, and right-side capture panel SHALL be hidden
- **AND** the page tabs SHALL remain open
