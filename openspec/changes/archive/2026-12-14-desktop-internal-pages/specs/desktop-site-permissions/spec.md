# Spec Delta

## MODIFIED Requirements

### Requirement: Permission prompts are dismissible address-bar bubbles

The permission prompt SHALL be non-modal: anchored to the address bar, it SHALL NOT dim or block the page, and only its own rectangle SHALL capture pointer input. The bubble SHALL be dismissible without making a decision, after which the request SHALL remain pending and a toolbar badge SHALL reopen it. The bubble and badge SHALL only appear while a page tab is active.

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

### Requirement: Pending requests are attributed to the requesting tab

A pending permission request SHALL belong to the page tab that requested it. The bubble and badge SHALL show only requests belonging to the active page tab; a request from a background tab SHALL wait and appear when its tab becomes active and the address field is not focused. Answering SHALL resolve only that request.

#### Scenario: Request from a background tab

- **WHEN** a background page tab requests notifications while another tab is active
- **THEN** no bubble SHALL be shown for the active tab
- **AND** activating the requesting tab SHALL show the bubble for that request

#### Scenario: Switch away from a pending request

- **WHEN** the bubble is visible and the user activates another tab
- **THEN** the bubble SHALL hide
- **AND** the request SHALL remain pending for its own tab

#### Scenario: Badge count is per active tab

- **WHEN** the active tab has two pending requests and another tab has one
- **THEN** the toolbar badge SHALL indicate two pending requests
- **AND** the other tab's request SHALL NOT be counted or shown

#### Scenario: Internal tabs never own requests

- **WHEN** an internal page tab is active
- **THEN** it SHALL NOT have pending site-permission requests
- **AND** the badge count SHALL reflect only page tabs

#### Scenario: Trust-boundary replacement resolves requests

- **WHEN** a page tab with a pending request navigates to an internal route
- **THEN** the pending request SHALL resolve as denied
- **AND** no decision SHALL be recorded

## ADDED Requirements

### Requirement: Internal pages do not request site permissions

Internal pages SHALL run as trusted application surfaces and SHALL NOT enter the site-permission prompt queue. A permission request originating from an internal page SHALL be answered without a user prompt.

#### Scenario: Internal page renders no prompt

- **WHEN** an internal page is displayed
- **THEN** the application SHALL NOT show a site-permission bubble or badge for it

#### Scenario: Internal page requests a permission

- **WHEN** an internal page triggers a site-permission request
- **THEN** the application SHALL NOT queue a user prompt
- **AND** it SHALL resolve the request without storing a site decision
