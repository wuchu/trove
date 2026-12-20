# Spec Delta

## ADDED Requirements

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

## REMOVED Requirements

### Requirement: One-shot capture parity

**Reason**: The panel's scan-then-select flow is removed. Users now save a single resource from the page context menu, which preserves data, blob, and HTTP support without a candidate list.

**Migration**: Right-click the resource on the page and choose 保存到我的库. The backend page scan remains available to the agent media tool, so agent workflows are unchanged.

### Requirement: Host-driven capture configuration

**Reason**: Per-tab video mode and gap-fill overrides leave the panel. Configuration becomes settings-only, per domain, with video off for unconfigured domains and gap fill per domain.

**Migration**: Users add each domain that should capture video in Settings and choose its mode and gap-fill preference. Domains absent from the list capture no video; the former global default and preconfigured douyin hosts no longer apply.
