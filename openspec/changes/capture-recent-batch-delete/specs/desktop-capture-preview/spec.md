# Spec Delta

## Purpose

Defines the visual preview behavior of the desktop Capture panel: thumbnails for recently saved media, in-panel large previews, previews for scanned page candidates, batch selection of recent items, and the resource and side-effect bounds of preview and batch operations.

## ADDED Requirements

### Requirement: Recent gallery selection mode

The Capture panel SHALL provide an explicit selection mode for the recent saved-item gallery. While selection mode is active, each gallery entry SHALL show a selection control, activating an entry SHALL toggle its selection instead of opening the preview, and the panel SHALL show the number of selected items and an exit control. Selection SHALL be scoped to the active tab and SHALL be cleared when selection mode is left.

#### Scenario: Enter selection mode

- **WHEN** the user activates the selection control in the recent gallery header
- **THEN** every gallery entry SHALL show a selection control
- **AND** the gallery SHALL show the selected count, a select-all-current control, a clear-selection control, and an exit control

#### Scenario: Toggle an entry

- **WHEN** the user activates a gallery entry while selection mode is active
- **THEN** that entry's selection state SHALL toggle
- **AND** the large preview SHALL NOT open

#### Scenario: Select all current entries

- **WHEN** the user activates select-all-current
- **THEN** every entry currently shown for the active tab SHALL be selected
- **AND** entries that are not currently shown SHALL NOT be selected

#### Scenario: Exit selection mode

- **WHEN** the user exits selection mode
- **THEN** the selected set SHALL be cleared
- **AND** gallery entries SHALL return to opening the preview when activated

#### Scenario: Selection is tab-scoped

- **WHEN** the active page tab changes
- **THEN** the gallery SHALL use the new active tab's selection state
- **AND** selections made for the previously active tab SHALL NOT apply to the new tab

#### Scenario: Removed entries leave the selection

- **WHEN** a selected entry is no longer present in the tab's snapshot
- **THEN** that entry SHALL be removed from the selected count
- **AND** the gallery SHALL NOT show a selection control for a missing entry

### Requirement: Batch move recent items to trash

The Capture panel SHALL let the user move all selected recent gallery items to the reversible trash in one confirmed action. The action SHALL use the existing trash semantics, SHALL process items with bounded concurrency, and SHALL report how many items succeeded and how many failed. A failed item SHALL remain selected so the user can retry it.

#### Scenario: Confirm batch trash

- **WHEN** the user activates batch trash with one or more selected entries
- **THEN** the panel SHALL ask for confirmation showing the selected count before deleting
- **AND** it SHALL NOT delete anything when the user cancels

#### Scenario: Batch trash succeeds

- **WHEN** the confirmed batch trash moves every selected item to the trash
- **THEN** the panel SHALL report the number of trashed items
- **AND** the selection SHALL be cleared and selection mode SHALL exit

#### Scenario: Batch trash partially fails

- **WHEN** some selected items cannot be moved to the trash
- **THEN** the panel SHALL report the number of failures
- **AND** the failed items SHALL remain selected for retry
- **AND** successfully trashed items SHALL be removed from the gallery

#### Scenario: Capture session continues

- **WHEN** a batch trash completes while a capture session is active
- **THEN** the session status, counters, and event log SHALL be unchanged
- **AND** newly saved items SHALL continue to appear in the gallery
