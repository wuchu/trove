# Spec Delta

## MODIFIED Requirements

### Requirement: Session snapshot and restore

The system SHALL retain one snapshot per open tab for the running desktop session and SHALL discard that tab's snapshot when the tab closes or the application restarts.

#### Scenario: Snapshot content

- **WHEN** a session snapshot is written
- **THEN** it SHALL include the owning tab id, session identity, status, counters, recent saved items, event log, and latest summary when the session is stopped

#### Scenario: Reopen the capture panel

- **WHEN** the capture panel requests a snapshot for the active tab
- **THEN** the capture host SHALL return that tab's current or most recently stopped snapshot
- **AND** it SHALL NOT return another tab's snapshot

#### Scenario: Throttled snapshot writes

- **WHEN** events arrive in rapid succession
- **THEN** the system SHALL throttle snapshot writes so that capture processing is not blocked by storage writes

#### Scenario: Tab close discards the snapshot

- **WHEN** a tab with a retained snapshot is closed
- **THEN** that tab's snapshot SHALL be discarded
- **AND** other tabs' snapshots SHALL remain available

#### Scenario: Application restart clears snapshots

- **WHEN** the desktop application restarts
- **THEN** no previous tab snapshot SHALL be restored

#### Scenario: Trashed recent item leaves the snapshot

- **WHEN** the user moves a recent saved item to the trash from the capture panel
- **THEN** the tab's subsequent snapshots SHALL omit that item from recent saved items
- **AND** the session counters, event log, and other recent items SHALL be unchanged
