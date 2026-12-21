# Desktop Site Permissions Specification

## Purpose

Defines how the application answers site permission requests from page tabs: what is granted silently, when the user is prompted, how prompts queue and resolve, and how decisions persist and can be revoked per profile.

## Requirements

### Requirement: Static allowlist is granted silently

The application SHALL grant a fixed set of safe permissions without prompting, and SHALL apply that allowlist identically to top-level documents and iframe requests. The current allowlist is fullscreen and clipboard-sanitized-write.

#### Scenario: Allowlisted permission from a top-level page

- **WHEN** a page tab's top-level document requests fullscreen
- **THEN** the request SHALL be granted without a modal

#### Scenario: Allowlisted permission from an iframe

- **WHEN** an iframe inside a page tab requests clipboard-sanitized-write
- **THEN** the request SHALL be granted without a modal

#### Scenario: Non-allowlisted permission from a top-level page

- **WHEN** a page tab's top-level document requests notifications
- **THEN** the request SHALL enter the prompt queue

### Requirement: Permission prompts form a queue

Every pending permission request SHALL be represented in the prompt surface until it is answered or resolves; a newer request SHALL NOT silently replace a pending one.

#### Scenario: Concurrent requests from several origins

- **WHEN** documents from two different origins request notifications while no prompt is open
- **THEN** the prompt surface SHALL show the first request and indicate one additional pending request
- **AND** answering the first request SHALL present the second request without requiring a new page event

#### Scenario: Answer the last pending request

- **WHEN** the user answers the only pending request
- **THEN** the prompt surface SHALL close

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

### Requirement: Decisions persist per profile

Allow and deny decisions made by the user SHALL be stored for the active data profile and SHALL survive application restarts. A later request matching a stored decision SHALL be answered automatically without a modal.

#### Scenario: Allowed decision survives restart

- **WHEN** the user allows notifications for an origin and restarts the application
- **THEN** a new notifications request from that origin SHALL be granted without a modal

#### Scenario: Denied decision survives restart

- **WHEN** the user denies camera access for an origin and restarts the application
- **THEN** a new camera request from that origin SHALL be denied without a modal

### Requirement: Decisions are keyed by origin and permission

The application SHALL answer requests using the requesting document's origin and the requested permission as the decision key; a decision SHALL NOT apply to other permissions or other origins.

#### Scenario: Different permission on the same origin

- **WHEN** the user has allowed notifications for an origin and the origin requests camera access
- **THEN** a permission modal SHALL be shown for camera access

#### Scenario: Same permission on a different origin

- **WHEN** the user has allowed notifications for origin A and origin B requests notifications
- **THEN** a permission modal SHALL be shown for origin B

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

### Requirement: Stored decisions can be reviewed and revoked

The application SHALL expose the stored permission decisions for the active profile and SHALL let the user revoke any entry or all entries. A revoked origin SHALL prompt again on its next matching request.

#### Scenario: Revoke a single decision

- **WHEN** the user revokes the allow decision for notifications on an origin
- **THEN** the next notifications request from that origin SHALL show a permission modal

#### Scenario: Revoke all decisions

- **WHEN** the user clears all stored permission decisions
- **THEN** every origin SHALL prompt again for previously decided permissions

### Requirement: Address-bar site info surfaces stored decisions

Activating the site chip SHALL open a non-modal address-bar popover for the active page tab's origin that shows the origin, its security state, and every stored permission decision for that origin only. Each decision SHALL be individually revocable from the popover, and a 重置此站点 action SHALL revoke all decisions for that origin while leaving other origins untouched. The popover SHALL NOT list pending requests, which remain the prompt bubble's responsibility.

#### Scenario: List the origin's decisions

- **WHEN** the active page tab's origin has allowed notifications and denied camera and the user activates the site chip
- **THEN** the popover SHALL show both decisions with their permission names and allow/deny outcomes

#### Scenario: Revoke one decision

- **WHEN** the user revokes the allowed notifications decision from the popover
- **THEN** that decision SHALL be removed from storage
- **AND** the next notifications request from the origin SHALL show a permission prompt

#### Scenario: Reset the origin

- **WHEN** the user chooses 重置此站点
- **THEN** all stored decisions for that origin SHALL be revoked
- **AND** decisions for other origins SHALL remain unchanged

#### Scenario: No decisions

- **WHEN** the active page tab's origin has no stored decisions
- **THEN** the popover SHALL show an empty state instead of a decision list
- **AND** the popover SHALL continue to show the origin and security state

#### Scenario: Other origins are excluded

- **WHEN** the profile stores decisions for several origins
- **THEN** the popover SHALL show only decisions whose origin matches the active page tab's origin

#### Scenario: Precedence over a pending prompt

- **WHEN** the permission prompt bubble is visible for a pending request and the user activates the site chip
- **THEN** the prompt bubble SHALL hide without deciding the request
- **AND** the request SHALL remain pending and its toolbar badge SHALL stay available
- **AND** the site info popover SHALL show only stored decisions

#### Scenario: Dismiss the popover

- **WHEN** the site info popover is open and the user presses Escape, clicks page content, switches tabs, navigates the active tab to a different origin, or the window loses focus
- **THEN** the popover SHALL hide
- **AND** no permission decision SHALL change

### Requirement: Isolated partitions do not inherit stored decisions

Agent runs using an isolated partition SHALL answer permission requests from an ephemeral decision set scoped to that partition; stored shared-identity decisions SHALL NOT apply to it, and its decisions SHALL be discarded when the partition is cleared.

#### Scenario: Isolated run requests a permission

- **WHEN** a tab in an isolated partition requests a permission that the shared identity has already allowed
- **THEN** the isolated tab SHALL NOT receive the shared decision

#### Scenario: Isolated partition is discarded

- **WHEN** an isolated run's partition is cleared
- **THEN** its permission decisions SHALL NOT appear in the stored decisions list

### Requirement: Internal pages do not request site permissions

Internal pages SHALL run as trusted application surfaces and SHALL NOT enter the site-permission prompt queue. A permission request originating from an internal page SHALL be answered without a user prompt.

#### Scenario: Internal page renders no prompt

- **WHEN** an internal page is displayed
- **THEN** the application SHALL NOT show a site-permission bubble or badge for it

#### Scenario: Internal page requests a permission

- **WHEN** an internal page triggers a site-permission request
- **THEN** the application SHALL NOT queue a user prompt
- **AND** it SHALL resolve the request without storing a site decision
