# Spec Delta

## ADDED Requirements

### Requirement: Window teardown completes despite destroyed objects

When the main window closes, the application SHALL complete cleanup of every owned surface (capture overlay, hover preview, omnibox, permission bubbles, chat sidecar, tab-view ownership, glass resources) even if one cleanup step fails on an already-destroyed object, and SHALL NOT surface an uncaught-exception dialog during normal window close or application quit.

#### Scenario: Close window with hover preview attached

- **WHEN** the user closes the window while a link hover-preview overlay is attached
- **THEN** the application SHALL destroy the hover-preview contents without throwing
- **AND** no error dialog SHALL appear

#### Scenario: One teardown step failure does not skip the rest

- **WHEN** any single teardown step for an overlay or view fails
- **THEN** the application SHALL continue with all remaining teardown steps
- **AND** it SHALL release omnibox, capture, and overlay module state so a subsequently created window starts clean

#### Scenario: Quit from the dock or menu bar

- **WHEN** the user quits the application while the window is open
- **THEN** the shutdown SHALL complete without an uncaught-exception dialog
- **AND** it SHALL NOT leave helper views or native overlays alive after the window is destroyed

#### Scenario: Stale window reference after close

- **WHEN** any retained reference queries attachment or overlay state after the window has been destroyed
- **THEN** the query SHALL return a safe negative result instead of throwing
