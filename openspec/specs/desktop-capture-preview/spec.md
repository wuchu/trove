# Desktop Capture Preview Specification

## Purpose

Defines the behavior of the desktop Capture panel surface: the single start/stop toggle, the tab-scoped activity gallery of capture outcomes, the in-panel detail area for a selected entry, and how one-shot saves appear alongside session captures.

## Requirements

### Requirement: Recent saved-item gallery

The Capture panel SHALL render a gallery of the active tab's recently saved media items, newest first, using the session snapshot's retained recent items. Each entry SHALL show a visual thumbnail for images and videos, a duplicate marker when the item matched an existing file, and a fallback indicator when no thumbnail can be produced. The gallery SHALL show an empty state when the active tab has no recent items.

#### Scenario: Item appears while capturing

- **WHEN** a capture session saves a new media item for the active tab
- **THEN** the gallery SHALL add that item's thumbnail without requiring a panel reopen
- **AND** previously displayed entries SHALL keep their order

#### Scenario: Gallery is tab-scoped

- **WHEN** the active page tab changes
- **THEN** the gallery SHALL show the new active tab's recent items
- **AND** it SHALL NOT show items from the previously active tab

#### Scenario: Duplicate is marked

- **WHEN** a saved item is reported as a duplicate
- **THEN** its gallery entry SHALL carry a visible duplicate marker
- **AND** it SHALL still show a thumbnail when the existing file has one

#### Scenario: Gallery survives panel reopen

- **WHEN** the user reopens the panel for a tab that has a current or stopped session snapshot
- **THEN** the gallery SHALL restore that tab's recent items from the snapshot

#### Scenario: Empty gallery

- **WHEN** the active tab has no saved items in the current or restored session
- **THEN** the gallery SHALL show an empty-state message instead of placeholder tiles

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

### Requirement: Scan candidate thumbnails

The Capture panel SHALL show a visual thumbnail for each scanned candidate whose source can be rendered, and SHALL fall back to a type indicator for candidates that cannot be rendered. Candidate thumbnails SHALL load lazily as rows become visible, and a missing or failed thumbnail SHALL NOT block candidate selection or saving.

#### Scenario: Image candidate shows a preview

- **WHEN** a scan returns an image or poster candidate and its thumbnail can be retrieved
- **THEN** the candidate row SHALL show that thumbnail next to its metadata

#### Scenario: Preview unavailable

- **WHEN** a candidate's thumbnail cannot be retrieved, is not a renderable image type, or uses a context-bound `blob:` source
- **THEN** the candidate row SHALL show a type indicator in place of the thumbnail
- **AND** the user SHALL still be able to select and save that candidate

#### Scenario: Large candidate set

- **WHEN** a scan returns many candidates
- **THEN** thumbnails SHALL be requested only for candidates that become visible
- **AND** the panel SHALL remain responsive while thumbnails load

### Requirement: Preview retrieval bounds

Candidate preview retrieval SHALL accept only `http:` and `https:` sources, SHALL reject sources whose response bytes exceed 2 MB, SHALL limit concurrent retrievals for one tab to four, and SHALL cache successful previews for reuse. Retrievals SHALL use the owning page tab's session and send the candidate's page origin as the referrer.

#### Scenario: Oversized source

- **WHEN** a candidate source returns more than 2 MB of bytes
- **THEN** the preview SHALL be rejected and the row SHALL fall back to the type indicator

#### Scenario: Authentication-gated source

- **WHEN** a candidate source requires the cookies of the capturing page
- **THEN** retrieval SHALL reuse that tab's session so the preview resolves when the page itself can load it

#### Scenario: Repeated request

- **WHEN** the panel requests a preview that was already retrieved successfully
- **THEN** the cached result SHALL be returned without another network request

#### Scenario: Non-http source

- **WHEN** a candidate source uses a scheme other than `http:` or `https:`
- **THEN** the preview request SHALL be rejected without network access

### Requirement: Preview retrieval is side-effect free

Preview retrieval SHALL NOT attach a debugger session, write to the VFS, emit capture events, alter session counters, or modify the captured page's DOM or scripts.

#### Scenario: Preview during active capture

- **WHEN** a candidate preview is retrieved while a capture session is active for that tab
- **THEN** the session's counters, event log, and saved items SHALL remain unchanged by the preview
- **AND** the existing capture debugger session SHALL NOT be re-attached or detached

#### Scenario: Preview for a stopped session

- **WHEN** the panel shows a stopped session's gallery
- **THEN** displaying and opening its previews SHALL NOT start a capture session
