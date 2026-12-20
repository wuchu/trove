# Spec Delta

## MODIFIED Requirements

### Requirement: Capture mode selection

The system SHALL select a video capture mode per page host from per-domain configuration. A domain entry supplies the video mode and the gap-fill choice for that host. A host without a configured entry SHALL capture no video. The capture-videos switch remains a global master switch over every domain.

#### Scenario: Global default

- **WHEN** no configured domain matches the page host
- **THEN** the system treats video capture as off for that host
- **AND** it records no download candidate or assembly job

#### Scenario: Host override

- **WHEN** a configured domain entry matches the page host
- **THEN** the system uses that entry's video capture mode

#### Scenario: Buffer-only host

- **WHEN** the selected mode is `buffer-only`
- **THEN** video responses are processed by buffered assembly
- **AND** the direct video download pipeline is not used for that resource

#### Scenario: Re-download host

- **WHEN** the selected mode is `re-download`
- **THEN** video responses are processed by the existing direct video download pipeline
- **AND** buffered assembly is not used for that resource

#### Scenario: Configuration change

- **WHEN** a domain's video capture configuration changes while capture is active
- **THEN** responses observed after the change use the new values
- **AND** existing assembly jobs retain the mode under which they started

#### Scenario: Domain entry removed

- **WHEN** the user removes a domain from the configuration while capture is active
- **THEN** responses from that host observed after removal SHALL capture no video
- **AND** existing assembly jobs SHALL continue and finish

## REMOVED Requirements

### Requirement: Video statistics display

**Reason**: The desktop Capture panel no longer renders capture counters or a statistics summary. Per-entry outcomes in the panel activity gallery replace the video count, skipped count, failed count, and total-size display.

**Migration**: Session counters remain available programmatically. Users see each video's outcome in the panel gallery and its details in the detail area; aggregate totals are no longer surfaced in the panel.
