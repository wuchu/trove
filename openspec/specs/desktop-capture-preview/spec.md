# Desktop Capture Preview Specification

## Purpose

Defines the behavior of the desktop Capture panel surface: the single start/stop toggle, the tab-scoped activity gallery of capture outcomes, the in-panel detail area for a selected entry, and how one-shot saves appear alongside session captures.

## Requirements

### Requirement: Capture panel toggle

The Capture panel SHALL expose capture start and stop through one icon toggle instead of separate buttons. The toggle SHALL show a start affordance while the active tab has no active session and a stop affordance while its session is active. The panel SHALL NOT render a textual capture status such as 捕获中, 已停止, or 已中断; outcome feedback SHALL come from the activity gallery.

#### Scenario: Idle toggle starts capture

- **WHEN** the active page tab has no active session
- **THEN** the toggle SHALL show the start affordance
- **AND** activating it SHALL start a capture session for that tab

#### Scenario: Active toggle stops capture

- **WHEN** the active tab has an active capture session
- **THEN** the toggle SHALL show the stop affordance
- **AND** activating it SHALL stop that tab's session

#### Scenario: Toggle is unavailable for internal tabs

- **WHEN** the active tab is an internal page
- **THEN** the toggle SHALL be disabled

#### Scenario: No textual status

- **WHEN** a session starts, stops, or ends with an error
- **THEN** the panel SHALL NOT render a status sentence
- **AND** the toggle SHALL reflect only whether the session is active

### Requirement: Recent saved-item gallery

The Capture panel SHALL render a tab-scoped activity gallery of the active tab's recent capture entries, newest first: saved results, duplicates, skipped and failed captures, and one-shot saves. Each entry SHALL show a thumbnail when one can be produced, a duplicate marker when applicable, and a colored status indicator for exactly one outcome: success, duplicate, skipped with reason, or failed. The gallery SHALL show an empty state when the tab has no entries.

#### Scenario: Item appears while capturing

- **WHEN** a capture session saves a new media item for the active tab
- **THEN** the gallery SHALL add that item's thumbnail without requiring a panel reopen
- **AND** previously displayed entries SHALL keep their order

#### Scenario: Gallery is tab-scoped

- **WHEN** the active page tab changes
- **THEN** the gallery SHALL show the new active tab's recent entries
- **AND** it SHALL NOT show entries from the previously active tab

#### Scenario: Duplicate is marked

- **WHEN** a saved item is reported as a duplicate
- **THEN** its gallery entry SHALL show the outcome as duplicate, distinct from other skips
- **AND** it SHALL still show a thumbnail when the existing file has one

#### Scenario: Gallery survives panel reopen

- **WHEN** the user reopens the panel for a tab that has a current or stopped session
- **THEN** the gallery SHALL restore that tab's recent entries from the snapshot

#### Scenario: Empty gallery

- **WHEN** the active tab has no capture entries in the current or restored session
- **THEN** the gallery SHALL show an empty-state message instead of placeholder tiles

#### Scenario: Summary stays on one line

- **WHEN** a gallery entry renders
- **THEN** its kind, size or time, and source SHALL occupy a single line
- **AND** the source SHALL ellipsize when it does not fit

#### Scenario: Skipped entry shows its reason

- **WHEN** a resource is skipped during capture
- **THEN** its gallery entry SHALL show the outcome as skipped and the human-readable reason
- **AND** the entry SHALL NOT show a media thumbnail unless the skipped resource is a duplicate with an existing file

#### Scenario: Failed entry appears

- **WHEN** reading or saving a resource fails during capture
- **THEN** its gallery entry SHALL show the outcome as failed
- **AND** the entry SHALL remain in the gallery until it falls out of the bounded list

#### Scenario: Outcome indicator uses status colors

- **WHEN** the gallery shows success, duplicate, skipped, and failed entries
- **THEN** each row SHALL show one colored status dot: green for success, orange for duplicate or skipped, and red for failed
- **AND** the outcome text and skip reason SHALL remain available in the dot's accessible label

#### Scenario: One-shot save appears in the gallery

- **WHEN** the user saves a resource from the page context menu while the Capture panel is open or later reopened
- **THEN** that tab's gallery SHALL include the saved item
- **AND** the entry SHALL NOT change session counters or the session event log

### Requirement: Hover image preview

While the pointer rests on a gallery entry, the Capture panel SHALL show a floating image-only preview over the page area to the left of the panel, sized to the image within fixed minimum and maximum bounds. The preview SHALL show no metadata, SHALL NOT change the active tab, focus, or window size, and SHALL disappear when the pointer leaves the row, the feed scrolls, the tab changes, or the panel hides. Entries without a previewable image SHALL show an error icon instead.

#### Scenario: Hover an image entry

- **WHEN** the pointer rests on a saved image entry
- **THEN** a preview SHALL appear to the left of the panel showing that image
- **AND** the page tab, focus, and window size SHALL remain unchanged

#### Scenario: Hover a video entry

- **WHEN** the pointer rests on a saved video entry
- **THEN** the preview SHALL show the item's thumbnail image

#### Scenario: Adaptive size

- **WHEN** the preview image is larger than the maximum bounds
- **THEN** the preview SHALL scale it down within the maximum width and height
- **AND** images smaller than the minimum bounds SHALL be shown in the minimum box without cropping

#### Scenario: Dismiss the preview

- **WHEN** the pointer leaves the row, the feed scrolls, the tab changes, or the panel is hidden
- **THEN** the preview SHALL disappear

#### Scenario: Failed entry shows an error icon

- **WHEN** the pointer rests on an entry without a previewable image, such as a failed capture or a context-bound blob source
- **THEN** the preview SHALL show an error icon instead of an image

### Requirement: Feed row metadata expansion

Each gallery entry SHALL offer a text-only expand control that reveals resource metadata inline below the row without leaving the panel. At most one entry across the panel SHALL be expanded at a time, and expanding another entry SHALL collapse the previous one. The expanded area SHALL show the outcome, media type, size, capture time, source URL, page URL, and hash when known, and SHALL NOT render a media surface.

#### Scenario: Expand an entry

- **WHEN** the user activates an entry's expand control
- **THEN** a text-only metadata block SHALL appear directly below that row
- **AND** the control SHALL report its expanded state

#### Scenario: One entry expanded at a time

- **WHEN** the user expands another entry while one is already expanded
- **THEN** the previous entry SHALL collapse
- **AND** only one metadata block SHALL remain visible

#### Scenario: Collapse the expanded entry

- **WHEN** the user activates the expand control of the already expanded entry
- **THEN** its metadata block SHALL disappear

### Requirement: In-panel media preview

Activating a gallery entry SHALL open a larger preview inside the Capture panel without navigating the page tab, changing the active tab, or resizing the window. Images SHALL display at a larger size, and videos SHALL offer playback with the thumbnail as poster. The preview SHALL be dismissible and SHALL NOT trap focus or block capture controls.

#### Scenario: Open an image preview

- **WHEN** the user activates an image entry in the gallery
- **THEN** the panel SHALL show a larger rendering of that image
- **AND** the page view and active tab SHALL remain unchanged

#### Scenario: Open a video preview

- **WHEN** the user activates a video entry in the gallery
- **THEN** the panel SHALL show a playable video surface using the item's thumbnail as poster

#### Scenario: Dismiss the preview

- **WHEN** the user closes the preview
- **THEN** the panel SHALL return to the gallery and capture controls state without reloading the panel
