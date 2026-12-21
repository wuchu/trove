# desktop-capture-host Specification

## Purpose
TBD - created by archiving change add-capture-browser. Update Purpose after archive.
## Requirements
### Requirement: Per-view debugger session

The desktop capture host SHALL attach at most one debugger session to a given web content view, SHALL share that session between capture and agent automation, and SHALL allow different views to run capture sessions concurrently.

#### Scenario: Start capture for a view

- **WHEN** capture is started for a content view
- **THEN** the host SHALL attach one debugger session to that view
- **AND** it SHALL enable the CDP Network domain

#### Scenario: Agent uses the same view

- **WHEN** an agent run observes or automates a view that already has a capture session
- **THEN** the host SHALL reuse the existing debugger session
- **AND** it SHALL NOT attempt a second attach

#### Scenario: Concurrent views capture independently

- **WHEN** two different content views each start capture
- **THEN** each view SHALL own its own debugger session and capture session
- **AND** stopping or detaching one view's session SHALL NOT affect the other

#### Scenario: Stop capture

- **WHEN** capture is stopped or the view is closed
- **THEN** the host SHALL detach that view's debugger session
- **AND** it SHALL NOT detach another view's session

### Requirement: Image capture parity

The desktop host SHALL detect image responses, read their bodies, and ingest them into the VFS with content-hash deduplication and the configured eligibility rules.

#### Scenario: Image response detected

- **WHEN** a captured response has an image MIME type
- **AND** the response is within the configured size limit
- **THEN** the host SHALL read the response body
- **AND** it SHALL ingest the bytes into the VFS

#### Scenario: Duplicate image

- **WHEN** an ingested image has the same content hash as an existing file
- **THEN** the host SHALL report the result as a duplicate without creating a second file

#### Scenario: Oversized or unsupported response

- **WHEN** a response exceeds the configured size limit or has an unsupported type
- **THEN** the host SHALL skip it and record the reason

### Requirement: Video re-download parity

The desktop host SHALL support the `re-download` video mode by re-fetching complete video URLs with the active session's credentials.

#### Scenario: Video response detected in re-download mode
- **WHEN** the capture mode for the page host is `re-download`
- **AND** a response is identified as an eligible video
- **THEN** the host SHALL record a download candidate
- **AND** it SHALL fetch the complete resource using the shared web session
- **AND** it SHALL ingest the fetched bytes

#### Scenario: Re-download fails
- **WHEN** the complete video fetch fails
- **THEN** the host SHALL record the failure in the capture session
- **AND** it SHALL NOT retry indefinitely

### Requirement: Buffer-only video assembly parity

The desktop host SHALL support the `buffer-only` video mode using response byte ranges and SHALL only ingest a video when the observed ranges cover the whole resource or the configured gap-fill succeeds.

#### Scenario: Range responses observed
- **WHEN** the page host uses `buffer-only` mode
- **AND** video responses report content ranges
- **THEN** the host SHALL maintain a range ledger per resource

#### Scenario: Full coverage
- **WHEN** the range ledger covers the entire resource
- **THEN** the host SHALL assemble the resource and ingest it
- **AND** it SHALL verify coverage before completion

#### Scenario: Gaps with gap fill enabled
- **WHEN** the ledger has gaps and gap fill is enabled
- **THEN** the host SHALL request only the missing ranges with the page's credentials
- **AND** it SHALL ingest the resource only after the ledger is complete

#### Scenario: Gaps with gap fill disabled
- **WHEN** the ledger has gaps and gap fill is disabled
- **THEN** the host SHALL discard the assembly
- **AND** it SHALL record a skipped video event with the reason

### Requirement: Separate audio and video track muxing

When a page serves one video as separate audio and video resources, the desktop host SHALL retain both tracks and SHALL produce a single playable file by muxing them before ingest.

#### Scenario: Separate tracks observed
- **WHEN** a video page produces an audio-only resource and a video-only resource for the same page and video session
- **THEN** the host SHALL group the tracks by page and video session
- **AND** it SHALL retain both completed tracks

#### Scenario: Mux succeeds
- **WHEN** both tracks of a grouped video are complete
- **THEN** the host SHALL mux them into one playable file before ingest
- **AND** the ingested asset SHALL contain both audio and video streams

#### Scenario: Mux fails
- **WHEN** muxing fails or the tracks cannot be paired
- **THEN** the host SHALL retain the individual tracks
- **AND** it SHALL record the reason in the capture session

### Requirement: Pointer save to library

The desktop host SHALL offer a page context-menu action that saves the media resource under the pointer into the media library as a one-shot capture. It SHALL resolve images, videos, audio, posters, and CSS background images from the click coordinates, accept `http:`, `https:`, `data:`, and `blob:` sources using the page's session, dedupe by content hash, and never create or modify a capture session or its debugger.

#### Scenario: Image under the pointer

- **WHEN** the user opens the context menu over an image and chooses 保存到我的库
- **THEN** the host SHALL fetch and ingest that image
- **AND** the saved item SHALL be visible in the media library

#### Scenario: Background image under the pointer

- **WHEN** the user opens the context menu over an element that renders a CSS background image
- **THEN** the context menu SHALL offer 保存到我的库 for that background source
- **AND** choosing it SHALL ingest the background image

#### Scenario: In-memory source

- **WHEN** the resolved source is a `blob:` or `data:` URL
- **THEN** the host SHALL read it through the page context before ingest
- **AND** the saved item SHALL carry the page URL as its capture context

#### Scenario: Nothing saveable under the pointer

- **WHEN** the click coordinates match no image, video, audio, poster, or background image source
- **THEN** the context menu SHALL NOT offer 保存到我的库

#### Scenario: Duplicate content

- **WHEN** the resolved resource matches an existing file's content hash
- **THEN** the host SHALL report a duplicate without creating a second file

#### Scenario: No session created

- **WHEN** the user saves a resource from the context menu while no capture session is active for that tab
- **THEN** the host SHALL NOT start a session
- **AND** the saved item SHALL still appear in that tab's panel activity gallery

### Requirement: Capture gating and session events

The desktop capture host SHALL capture only for views that the user or an agent run has explicitly opted in, and SHALL report capture events to the application UI with the owning tab id.

#### Scenario: View without opt-in

- **WHEN** a content view has not been opted in by the user or an agent run
- **THEN** the host SHALL NOT attach a capture session to it

#### Scenario: Capture produces an event

- **WHEN** a candidate is saved, skipped, duplicated, or fails
- **THEN** the host SHALL emit a capture event carrying the owning tab id
- **AND** the owning session SHALL record it in its bounded event log

#### Scenario: Capture session ownership

- **WHEN** a content view owns an active capture session
- **THEN** only that view's tab SHALL report that session
- **AND** another view SHALL NOT report it as its own

#### Scenario: Concurrent session events

- **WHEN** two tabs capture at the same time
- **THEN** each event SHALL be attributed to its owning tab
- **AND** a consumer filtering by tab SHALL see only that tab's events

### Requirement: Settings-driven capture configuration

The desktop capture host SHALL derive capture behavior from persisted per-domain settings: each configured domain supplies a video mode and a gap-fill choice, and a domain without an entry captures no video. Enabled video types, the capture-videos switch, and size limits apply to every domain. A capture session SHALL use the settings in effect when it starts or when a response is observed; there is no per-tab override.

#### Scenario: Configured domain captures video

- **WHEN** capture observes a video response whose host matches a configured domain
- **THEN** the host SHALL handle the response with that domain's video mode and gap-fill choice
- **AND** the session snapshot SHALL report the effective values

#### Scenario: Unconfigured domain stays off

- **WHEN** capture observes a video response whose host has no configured entry
- **THEN** the host SHALL NOT record a video candidate, assembly job, or download
- **AND** it SHALL record a skip with the video-disabled reason in the owning tab's session

#### Scenario: Concurrent sessions share settings

- **WHEN** multiple sessions capture at the same time
- **THEN** each SHALL use the per-domain settings for the page it is capturing

#### Scenario: Configuration change

- **WHEN** a domain's settings change while capture is active
- **THEN** responses observed after the change SHALL use the new values
- **AND** existing assembly jobs SHALL retain the mode under which they started

#### Scenario: Enabled types and limits

- **WHEN** a video response's MIME type is not in the enabled list, capture videos is off, or a size limit is exceeded
- **THEN** the host SHALL skip the response
- **AND** it SHALL record the skip reason in the owning tab's session

