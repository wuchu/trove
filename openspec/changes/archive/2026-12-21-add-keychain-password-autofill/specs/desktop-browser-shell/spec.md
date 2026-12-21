# Spec Delta

## MODIFIED Requirements

### Requirement: Untrusted content isolation

Page views SHALL render untrusted sites with sandboxing and context isolation enabled and without Node.js integration. A page view MAY load one app-approved content preload whose only purpose is the credential autofill affordance and its narrow, sender-verified IPC; that preload SHALL expose no page-world API. Internal tab views MAY use the trusted app preload and SHALL be restricted to application-owned `trove://` routes.

#### Scenario: Create a page content view

- **WHEN** the application creates a page content view
- **THEN** the view SHALL run with sandboxing and context isolation enabled
- **AND** it SHALL NOT have Node.js integration or the webview tag enabled
- **AND** any preload SHALL be the app-approved credential preload only

#### Scenario: Create a section view

- **WHEN** the application creates an internal tab
- **THEN** it SHALL use the trusted app partition and app-approved preload
- **AND** it SHALL NOT navigate to arbitrary web URLs

#### Scenario: Site attempts privileged access

- **WHEN** a site in a page view attempts to access Node.js or the general application IPC bridge
- **THEN** the access SHALL fail
- **AND** the only reachable IPC SHALL be the credential preload's narrow, sender-verified channels

#### Scenario: Page content navigates to an internal route

- **WHEN** a page view attempts to navigate to a `trove://` address
- **THEN** the page view SHALL NOT load the internal page
- **AND** the application SHALL open that route in a new internal tab
