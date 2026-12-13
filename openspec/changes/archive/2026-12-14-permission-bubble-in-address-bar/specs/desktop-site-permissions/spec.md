# Spec Delta

## MODIFIED Requirements

### Requirement: Permission prompts form a queue

Every pending permission request SHALL be represented in the prompt surface until it is answered or resolves; a newer request SHALL NOT silently replace a pending one.

#### Scenario: Concurrent requests from several origins

- **WHEN** documents from two different origins request notifications while no prompt is open
- **THEN** the prompt surface SHALL show the first request and indicate one additional pending request
- **AND** answering the first request SHALL present the second request without requiring a new page event

#### Scenario: Answer the last pending request

- **WHEN** the user answers the only pending request
- **THEN** the prompt surface SHALL close

### Requirement: Unanswered requests expire without a durable decision

An unanswered request SHALL resolve as denied when its requesting tab navigates away or closes. It SHALL NOT be recorded as a stored decision; ignoring, dismissing, or hiding the prompt SHALL NOT resolve the request.

#### Scenario: Tab navigates away

- **WHEN** a queued permission request is not answered and its tab navigates to another document
- **THEN** that request SHALL resolve as denied
- **AND** the origin's next identical request SHALL prompt again

#### Scenario: Ignore the prompt

- **WHEN** the user neither answers nor dismisses a pending request and the tab stays on the document
- **THEN** the request SHALL remain pending indefinitely
- **AND** no decision SHALL be recorded

#### Scenario: Tab closes

- **WHEN** a tab with a pending request is closed
- **THEN** that request SHALL resolve as denied
- **AND** no decision SHALL be recorded

## ADDED Requirements

### Requirement: Permission prompts are dismissible address-bar bubbles

The permission prompt SHALL be non-modal: anchored to the Home address bar, it SHALL NOT dim or block the page, and only its own rectangle SHALL capture pointer input. The bubble SHALL be dismissible without making a decision, after which the request SHALL remain pending and a toolbar badge SHALL reopen it.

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

### Requirement: Pending requests are attributed to the requesting tab

A pending permission request SHALL belong to the page tab that requested it. The bubble and badge SHALL show only requests belonging to the active tab; a request from a background tab SHALL wait and appear when its tab becomes active and the address field is not focused. Answering SHALL resolve only that request.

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
