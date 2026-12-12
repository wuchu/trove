# Spec Delta

## MODIFIED Requirements

### Requirement: Embedded backend lifecycle

The application SHALL manage the backend process lifecycle, including startup, graceful shutdown, crash recovery, and avoiding orphaned listeners. Crash recovery SHALL be visible in the shell UI, not only inside the settings page.

#### Scenario: Start the backend
- **WHEN** the application starts
- **THEN** it SHALL start the backend before accepting capture requests

#### Scenario: Quit the application
- **WHEN** the user quits the application
- **THEN** the application SHALL stop the backend gracefully
- **AND** it SHALL NOT leave a listening process behind

#### Scenario: Backend crashes
- **WHEN** the backend exits unexpectedly
- **THEN** the application SHALL surface the failure
- **AND** it SHALL attempt a bounded restart

#### Scenario: Backend crash is visible in the shell
- **WHEN** the backend status becomes `restarting` or `unavailable` while the app is running
- **THEN** the shell UI SHALL show a persistent notice that the backend crashed or is restarting, including the restart count
- **AND** when the restart limit is reached the notice SHALL offer a manual restart action

### Requirement: Diagnostics

The application SHALL provide user-visible diagnostics for backend health, capture failures, and agent failures. The settings diagnostics section SHALL additionally expose environment identity, recent error records, and redacted export actions so a user can file a usable bug report.

#### Scenario: Capture failure
- **WHEN** a capture or agent operation fails
- **THEN** the application SHALL surface a readable error in the UI
- **AND** it SHALL write a diagnostic log without credentials

#### Scenario: Diagnostics panel fields
- **WHEN** the user opens settings → diagnostics
- **THEN** the panel SHALL show the application version, Electron / Node / Chromium versions, the active data profile, the workspace path, and the backend state with restart count
- **AND** it SHALL list the most recent error and crash records from the local logs

#### Scenario: Copy diagnostics
- **WHEN** the user activates "copy diagnostics"
- **THEN** the application SHALL place a structured, redacted diagnostic summary on the clipboard covering the panel fields and recent error records
- **AND** the summary SHALL NOT contain cookies, tokens, passwords, or media file contents

#### Scenario: Open log directory
- **WHEN** the user activates "open log directory"
- **THEN** the system file manager SHALL open the active profile's log directory
