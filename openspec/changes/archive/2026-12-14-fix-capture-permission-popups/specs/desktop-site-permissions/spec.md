# Spec Delta

## Purpose

Defines how the application answers site permission requests from page tabs: what is granted silently, when the user is prompted, how prompts queue and resolve, and how decisions persist and can be revoked per profile.

## ADDED Requirements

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

Every pending permission request SHALL be represented in the prompt surface until it is answered or expires; a newer request SHALL NOT silently replace a pending one.

#### Scenario: Concurrent requests from several origins

- **WHEN** documents from two different origins request notifications while no modal is open
- **THEN** the modal SHALL show the first request and indicate one additional pending request
- **AND** answering the first request SHALL present the second request without requiring a new page event

#### Scenario: Answer the last pending request

- **WHEN** the user answers the only pending request
- **THEN** the modal SHALL close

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

An unanswered request SHALL resolve as denied after the request timeout. The expiry SHALL be visible in the prompt queue while it occurs and SHALL NOT be recorded as a stored decision.

#### Scenario: Timeout resolves a pending request

- **WHEN** a queued permission request is not answered within the timeout
- **THEN** that request SHALL resolve as denied
- **AND** the origin's next identical request SHALL prompt again

### Requirement: Stored decisions can be reviewed and revoked

The application SHALL expose the stored permission decisions for the active profile and SHALL let the user revoke any entry or all entries. A revoked origin SHALL prompt again on its next matching request.

#### Scenario: Revoke a single decision

- **WHEN** the user revokes the allow decision for notifications on an origin
- **THEN** the next notifications request from that origin SHALL show a permission modal

#### Scenario: Revoke all decisions

- **WHEN** the user clears all stored permission decisions
- **THEN** every origin SHALL prompt again for previously decided permissions

### Requirement: Isolated partitions do not inherit stored decisions

Agent runs using an isolated partition SHALL answer permission requests from an ephemeral decision set scoped to that partition; stored shared-identity decisions SHALL NOT apply to it, and its decisions SHALL be discarded when the partition is cleared.

#### Scenario: Isolated run requests a permission

- **WHEN** a tab in an isolated partition requests a permission that the shared identity has already allowed
- **THEN** the isolated tab SHALL NOT receive the shared decision

#### Scenario: Isolated partition is discarded

- **WHEN** an isolated run's partition is cleared
- **THEN** its permission decisions SHALL NOT appear in the stored decisions list
