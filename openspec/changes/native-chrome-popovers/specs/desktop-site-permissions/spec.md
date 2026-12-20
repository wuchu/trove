# Spec Delta

## MODIFIED Requirements

### Requirement: Permission prompts are dismissible address-bar bubbles

The permission prompt SHALL be non-modal: anchored to the address bar and presented in its own non-activating floating window above the main window, it SHALL NOT dim or block the page, and only its own rectangle SHALL capture pointer input. The bubble SHALL be dismissible without making a decision, after which the request SHALL remain pending and a toolbar badge SHALL reopen it. The bubble and badge SHALL only appear while a page tab is active.

#### Scenario: Page stays interactive

- **WHEN** the permission bubble is visible and the user clicks or scrolls page content outside the bubble
- **THEN** the page SHALL receive the interaction normally
- **AND** the bubble SHALL hide without deciding the request

#### Scenario: Escape dismisses without deciding

- **WHEN** the permission bubble is visible and the user presses Escape
- **THEN** the bubble SHALL hide
- **AND** the request SHALL remain pending
- **AND** the toolbar badge SHALL be shown

#### Scenario: Badge reopens a dismissed request

- **WHEN** a dismissed request is still pending and the user activates the toolbar badge
- **THEN** the bubble SHALL show that request again

#### Scenario: Address bar focus defers the bubble

- **WHEN** the permission bubble is visible and the user focuses the address field
- **THEN** the bubble SHALL hide and address-bar input SHALL work normally
- **AND** the request SHALL remain pending

#### Scenario: Internal tab hides pending bubbles

- **WHEN** the user activates a tab showing an internal page
- **THEN** the permission bubble and badge SHALL be hidden
- **AND** pending requests SHALL remain attributed to their own page tabs

#### Scenario: Does not steal keyboard focus

- **WHEN** the permission bubble appears without a user action while the address field or page has keyboard focus
- **THEN** the bubble SHALL NOT take keyboard focus
- **AND** typing SHALL continue to reach the focused surface
