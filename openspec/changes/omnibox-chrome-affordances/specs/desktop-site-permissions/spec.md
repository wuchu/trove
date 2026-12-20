# Spec Delta

## ADDED Requirements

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
