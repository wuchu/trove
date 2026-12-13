# Spec Delta

## MODIFIED Requirements

### Requirement: Batch trash operations

The media library SHALL move a multi-item selection to the trash in one user action without a blocking confirmation, and SHALL report partial failures.

#### Scenario: Trash a selection
- **WHEN** the user activates batch trash on a multi-item selection
- **THEN** the system SHALL move each selected item to the trash
- **AND** it SHALL remove successfully trashed items from the media grid

#### Scenario: Batch confirmation
- **WHEN** the user requests batch trash
- **THEN** no blocking modal SHALL interrupt the action
- **AND** the selected count SHALL have been visible in the selection controls before the action

#### Scenario: Partial failure
- **WHEN** some items in the batch cannot be trashed
- **THEN** the system SHALL keep those items in the grid
- **AND** it SHALL report the number of failures and their reasons

#### Scenario: Empty selection
- **WHEN** the user requests batch trash with no selected items
- **THEN** the system SHALL NOT call the trash operation

## ADDED Requirements

### Requirement: Trash actions without blocking confirmation

The media library SHALL move a single active item to the trash immediately when the user activates its delete action, without a blocking confirmation. Irreversible deletions SHALL still require confirmation that states they cannot be undone.

#### Scenario: Single item trash
- **WHEN** the user activates the delete action on an active media item
- **THEN** the item SHALL move to the trash immediately
- **AND** no confirmation dialog SHALL appear first

#### Scenario: Purge keeps confirmation
- **WHEN** the user requests permanent deletion of a trashed item, a purge of a selection, or emptying the trash
- **THEN** the system SHALL ask for confirmation stating the action cannot be undone before deleting

### Requirement: Undo recently trashed items

After moving items to the trash, the media library SHALL offer a short-lived undo that restores exactly the items moved by that action. Undo SHALL NOT persist across application restarts.

#### Scenario: Undo notice appears
- **WHEN** one or more items are moved to the trash from the media library
- **THEN** the media library SHALL show a notice offering undo for a brief window
- **AND** the notice SHALL state how many items were trashed

#### Scenario: Undo restores the items
- **WHEN** the user activates undo on that notice
- **THEN** each item moved by that action SHALL be restored
- **AND** the restored items SHALL reappear in the active media view
- **AND** the trash count SHALL update

#### Scenario: Undo failure is reported
- **WHEN** some items cannot be restored during undo
- **THEN** the system SHALL report how many of those items failed to restore

#### Scenario: Undo requires the trash to still hold the items
- **WHEN** an item was permanently deleted before the user activates undo
- **THEN** that item SHALL NOT be restored
- **AND** the system SHALL report the failure without affecting the other items
