# Spec Delta

## ADDED Requirements

### Requirement: Tab capture activity feed

The host SHALL maintain a bounded, tab-scoped feed of capture outcomes for as long as the tab is open: saved items, duplicates, skipped captures with reasons, failed captures, and one-shot saves. The feed SHALL be exposed with the tab's capture snapshot even when no session exists, and SHALL be cleared when the tab closes or the application restarts.

#### Scenario: Feed without a session

- **WHEN** a tab has one-shot saves and has never started a capture session
- **THEN** the tab's snapshot SHALL include the feed entries
- **AND** the snapshot status SHALL remain idle

#### Scenario: Feed from a session

- **WHEN** a capture session saves, skips, or fails a resource
- **THEN** the feed SHALL record the outcome for that tab
- **AND** the feed order SHALL be newest first

#### Scenario: Feed is bounded

- **WHEN** more than 50 outcomes have been recorded for a tab
- **THEN** the system SHALL retain the newest 50 entries
- **AND** it SHALL discard the oldest entries first

#### Scenario: Feed is tab-scoped

- **WHEN** the active tab changes
- **THEN** the panel SHALL show the new active tab's feed
- **AND** the previous tab's feed SHALL remain retained for as long as that tab is open

## MODIFIED Requirements

### Requirement: Session summary

The system SHALL retain a summary of each tab's most recently stopped session until a new session starts in that tab or the tab closes. The summary SHALL remain available to programmatic consumers but SHALL NOT be rendered in the Capture panel as status text. Starting or stopping a session in one tab SHALL NOT replace another tab's summary.

#### Scenario: Summary content

- **WHEN** a session stops
- **THEN** that tab's summary SHALL include the session duration, saved, duplicate, skipped, and failed counts, saved bytes, image and video counts, and the most frequent skip or failure reasons

#### Scenario: New session replaces the summary

- **WHEN** a new session starts in a tab with a retained summary
- **THEN** that tab's previous summary SHALL be replaced
- **AND** other tabs' summaries SHALL remain unchanged

#### Scenario: Summary survives panel reopen

- **WHEN** the user reopens the capture panel on a tab with a retained summary
- **THEN** the panel SHALL render that tab's activity gallery
- **AND** it SHALL NOT display the retained summary as a status sentence

#### Scenario: Summaries are tab-scoped

- **WHEN** the active tab changes after a session stops
- **THEN** the panel SHALL show the new active tab's gallery or empty state
- **AND** it SHALL NOT show the stopped tab's entries

### Requirement: One-shot capture is independent of the capture session

The capture session model SHALL remain limited to continuous CDP capture. User-initiated one-shot saves SHALL not create a session, attach a debugger, or change a tab's session counters, event log, or summary; they SHALL appear in that tab's panel activity gallery instead.

#### Scenario: No session created

- **WHEN** the user saves one image from the page context menu
- **THEN** the system SHALL NOT create a capture session
- **AND** the session status SHALL remain unchanged

#### Scenario: Existing session remains active

- **WHEN** a session is active for tab A and the user performs a one-shot save on tab B
- **THEN** the tab A session SHALL remain active
- **AND** its counters, event log, and start time SHALL remain unchanged

#### Scenario: No debugger attach

- **WHEN** a one-shot save runs
- **THEN** the system SHALL NOT attach or detach the debugger for that tab

#### Scenario: Library visibility

- **WHEN** a one-shot save creates a new library item
- **THEN** the item SHALL be visible through the global media library and `file:captured`
- **AND** it SHALL appear in that tab's panel activity gallery
- **AND** it SHALL NOT change the session counters, session event log, or session summary

#### Scenario: One-shot save during an active session

- **WHEN** a one-shot save succeeds while that tab's capture session is active
- **THEN** the gallery SHALL add the saved entry
- **AND** the session's saved counter SHALL NOT increase
