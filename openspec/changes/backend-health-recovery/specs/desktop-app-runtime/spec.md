# Spec Delta

## MODIFIED Requirements

### Requirement: Embedded backend lifecycle

The application SHALL manage the backend process lifecycle, including startup, graceful shutdown, crash recovery, health-based degradation, and avoiding orphaned listeners. Crash recovery SHALL be visible in the shell UI, not only inside the settings page. A health-check failure SHALL be a supervised failure: it consumes the bounded restart budget and returns to healthy automatically once the backend responds again.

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

#### Scenario: Health check failure triggers restart

- **WHEN** a periodic backend health check fails while the backend is considered running
- **THEN** the application SHALL mark the backend degraded and enter the bounded restart flow
- **AND** the shell notice SHALL reflect the actual restart attempt count

#### Scenario: Health check recovery

- **WHEN** the backend process is still alive and a later health check succeeds after a degradation
- **THEN** the application SHALL return the backend status to running
- **AND** the shell notice SHALL clear without user action

#### Scenario: Restart terminates the previous listener

- **WHEN** a restart (automatic or manual) spawns a replacement backend
- **THEN** the application SHALL first terminate the tracked backend process and wait for it to exit up to a bounded timeout
- **AND** it SHALL NOT leave more than one backend holding the configured service ports

#### Scenario: Manual restart always reports progress

- **WHEN** the user activates manual restart from the shell notice or settings and it cannot complete
- **THEN** the application SHALL update the backend status to a non-stale state with an actionable error description
- **AND** the UI SHALL NOT remain frozen in an unchanged failure state with zero restarts
