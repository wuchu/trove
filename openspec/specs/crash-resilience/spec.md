# Crash Resilience Specification

## Purpose

Define process-level crash resilience for the desktop app: every long-lived process (Electron main, embedded backend, standalone app/vfs entries) must survive or report unexpected exceptions with a durable, redacted crash log, and renderer crashes must be visible and recoverable.

## Requirements

### Requirement: Main process exception fallback

The Electron main process SHALL register handlers for `uncaughtException` and `unhandledRejection`. A runtime exception MUST be written to the crash log, MUST surface a user-visible error dialog containing copyable error text, and MUST NOT terminate the process outright.

#### Scenario: Unhandled promise rejection

- **GIVEN** the desktop application is running
- **WHEN** a Promise rejects in the main process with no handler
- **THEN** the application SHALL write a structured crash record (timestamp, process, profile, app version, reason, stack)
- **AND** it SHALL keep running so existing windows and captures remain usable

#### Scenario: Repeated fatal exceptions

- **WHEN** the main process catches 3 uncaught exceptions from different sources within 60 seconds
- **THEN** the application SHALL persist the browser session and window state
- **AND** it SHALL shut down gracefully instead of continuing in a corrupted state

#### Scenario: Error dialog content

- **WHEN** a crash dialog is shown
- **THEN** it SHALL include the error summary and the log file path
- **AND** the text SHALL be copyable and contain no credentials or tokens

### Requirement: Backend and standalone entry exception fallback

The embedded backend process and the standalone `app` and `vfs` entries SHALL register `uncaughtException` / `unhandledRejection` handlers that write a redacted crash record to their logs and exit with a non-zero code, so the supervising lifecycle can restart them.

#### Scenario: Backend crash is reported before exit

- **GIVEN** the desktop application is running
- **WHEN** the backend utility process throws an uncaught exception
- **THEN** the backend SHALL log a structured crash record including its version and profile
- **AND** the process SHALL exit so the main process restart logic takes over

#### Scenario: Standalone run crash log

- **WHEN** a standalone `pnpm dev:app` or `pnpm dev:vfs` process hits an unhandled rejection
- **THEN** it SHALL write the crash record to its log output instead of terminating with only a stack trace on stderr

### Requirement: Crash log persistence

The desktop application SHALL persist crash and error records as JSONL files under the active profile's `<userData>/logs/` directory, with redaction of credential-like values, a per-file size cap, and rotation that bounds total disk usage.

#### Scenario: Log location follows the profile

- **WHEN** the application runs with a data profile
- **THEN** crash logs SHALL be written under that profile's user data directory
- **AND** development and production profiles SHALL NOT share log files

#### Scenario: Sensitive values are redacted

- **WHEN** a crash record or error line contains cookie, authorization, token, or password-like values
- **THEN** the persisted record SHALL redact those values before writing

#### Scenario: Rotation bounds disk usage

- **WHEN** a log file reaches the size cap
- **THEN** the application SHALL rotate the file
- **AND** it SHALL delete the oldest rotated files beyond the retention count

### Requirement: Renderer crash recovery for all surfaces

Every WebContents the application owns, including the trusted chrome/shell view, SHALL have a crash path: on `render-process-gone` (non-clean exit) or `unresponsive`, it SHALL recover the view or present a user-visible error, and SHALL record the event in the crash log.

#### Scenario: Shell view renderer gone

- **GIVEN** the main window is open
- **WHEN** the chrome view's render process crashes
- **THEN** the application SHALL reload or recreate the view without requiring an app restart
- **AND** it SHALL log the crash with the reason code

#### Scenario: Tab renderer crash keeps existing recovery

- **WHEN** a page tab's render process crashes
- **THEN** the application SHALL keep recovering the tab in place
- **AND** the recovery SHALL be recorded in the crash log
