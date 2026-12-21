# desktop-liquid-glass Specification

## Purpose

Defines native macOS Liquid Glass for the desktop shell: region-scoped material behind the title band, toolbar, and Copilot chat, with layout-driven geometry, dual-theme adaptation, readable content surfaces, and deterministic fallback.

## Requirements

### Requirement: Native macOS glass material

On macOS 26 or later, when glass is enabled, the trusted desktop application SHALL render the entire main window over one native `NSGlassEffectView` pane placed below the web content views, with the floating chat window using its own single rounded pane. The material SHALL show the desktop backdrop through transparent renderer canvases, SHALL NOT intercept pointer input, and SHALL keep native traffic lights, drag regions, resize edges, window shadow, and window corners functional.

#### Scenario: Apply glass on launch

- **WHEN** the desktop app launches on macOS 26 or later with glass enabled
- **THEN** the whole window SHALL render over one continuous glass pane
- **AND** the native traffic lights SHALL remain visible and functional within the reserved area
- **AND** pressing and dragging a non-interactive part of the title band SHALL still move the window
- **AND** interactive controls in the band and toolbar SHALL still receive clicks instead of starting a drag

#### Scenario: Floating chat glass

- **WHEN** the Copilot chat is floating as a sidecar window
- **THEN** the sidecar window SHALL render over a full-window glass pane with rounded corners
- **AND** the chat renderer canvas SHALL be transparent so the material is visible

#### Scenario: Docked chat glass

- **WHEN** the Copilot chat is docked
- **THEN** the docked chat column SHALL render over the same single window pane
- **AND** no material edge SHALL be drawn along the column's boundaries
- **AND** page and internal page content SHALL remain opaque over the pane

#### Scenario: Capture panel glass

- **WHEN** the Capture panel is open on a page tab and glass is enabled
- **THEN** the panel column SHALL render over the same single window pane
- **AND** no material edge SHALL be drawn along the panel's top or left boundaries
- **AND** the panel renderer canvas SHALL be transparent so the material is visible
- **AND** the panel background SHALL use the toolbar's theme-aware surface (`--glass-chrome-tint` plus `--chrome-band-surface`) so the two surfaces read as one material

#### Scenario: Capture panel glass fallback

- **WHEN** glass is unavailable, Reduce Transparency is enabled, or the window is in native fullscreen
- **THEN** the Capture panel SHALL keep an opaque surface
- **AND** its content SHALL remain legible without a desktop backdrop

#### Scenario: Material does not intercept input

- **WHEN** the glass pane is present
- **THEN** pointer input SHALL reach the chrome, chat, Capture panel, or active content view above it
- **AND** the glass layer SHALL NOT add a hit target of its own

### Requirement: Glass geometry follows layout

The main window's glass pane SHALL cover the window's content rectangle and SHALL follow the window size; no per-column material regions SHALL be derived from the panel layout.

#### Scenario: Window resize

- **WHEN** the window is resized, maximized, or restored
- **THEN** the glass pane SHALL match the new content rectangle
- **AND** no additional material region SHALL be introduced by the window chrome

#### Scenario: Navigation rail collapse or expand

- **WHEN** the chat toggles between docked and floating, or the window is resized
- **THEN** the window glass pane SHALL stay unchanged
- **AND** the docked chat column SHALL NOT add, remove, or shift a material region

#### Scenario: Home-only toolbar region

- **WHEN** any tab is active
- **THEN** the window glass pane SHALL remain present behind the title band and toolbar
- **AND** it SHALL remain present for internal page tabs as well

#### Scenario: Chat presentation change

- **WHEN** the chat switches between floating, docked, and off
- **THEN** the main window's pane SHALL stay unchanged
- **AND** the floating chat window SHALL keep its own full-window glass pane

#### Scenario: Capture panel open, close, and resize

- **WHEN** the Capture panel opens, closes, or is dragged to a new width
- **THEN** the window glass pane SHALL stay unchanged
- **AND** the panel SHALL keep rendering over it without adding or moving a material region
- **AND** the page content region SHALL keep the remainder

### Requirement: Chat panel glass tint

When glass is enabled, the docked chat column and the floating Copilot window SHALL render over the same theme-aware surface as the toolbar and the highlighted tab: the chrome field tint stacked with the black band, using the window's clear material rather than a fully clear or frosted canvas. Chat content surfaces (cards, bubbles, timeline rows, and the composer) SHALL keep their high-opacity material so messages and controls stay legible.

#### Scenario: Docked chat column

- **WHEN** the chat is docked and glass is enabled
- **THEN** the column SHALL paint the toolbar/tab surface over the window glass pane
- **AND** the surface SHALL follow the resolved theme, so dark theme reads as black glass and light theme as the light variant

#### Scenario: Floating Copilot window

- **WHEN** the chat floats as a sidecar window and glass is enabled
- **THEN** the whole window SHALL paint the toolbar/tab surface over the clear material
- **AND** it SHALL NOT request the regular frosted material
- **AND** the rounded window corners SHALL remain intact

#### Scenario: Theme change while running

- **WHEN** the user switches between light and dark while the chat is visible
- **THEN** the chat glass tint SHALL update with the rest of the glass surfaces without a reload
- **AND** chat text and cards SHALL keep the active theme's contrast

#### Scenario: Chat glass fallback

- **WHEN** glass is unavailable, Reduce Transparency is enabled, or the chat window is in native fullscreen
- **THEN** the chat surfaces SHALL render with the existing opaque theme surfaces
- **AND** they SHALL NOT expose the desktop backdrop

### Requirement: Dual-theme glass adaptation

The glass material and every glass tint SHALL follow the resolved application theme, not only the operating system appearance.

#### Scenario: Forced dark theme
- **WHEN** the user selects the dark theme while the operating system is light
- **THEN** the native material appearance and the chrome and chat tints SHALL switch to dark
- **AND** text and controls SHALL keep the dark theme palette

#### Scenario: Forced light theme
- **WHEN** the user selects the light theme while the operating system is dark
- **THEN** the native material appearance and the chrome and chat tints SHALL switch to light
- **AND** text and controls SHALL keep the light theme palette

#### Scenario: System theme changes while running
- **WHEN** the theme mode is `system` and the operating system appearance changes
- **THEN** the material appearance and tints SHALL update without an app relaunch

### Requirement: Readable content over glass

Glass SHALL be limited to the chrome and canvas layer. Chat content surfaces SHALL retain a high-opacity content material so messages, approvals, the tool timeline, and the composer remain legible over any desktop backdrop.

#### Scenario: Busy wallpaper

- **WHEN** a high-contrast or detailed wallpaper is behind the window
- **THEN** chat messages, approval cards, tool timeline rows, and the composer SHALL keep a high-opacity background
- **AND** their text SHALL remain legible
- **AND** the glass canvas SHALL NOT reduce text contrast below the readable threshold of the active theme

#### Scenario: Surface distinction survives glass

- **WHEN** glass is enabled
- **THEN** the title band SHALL keep the clear-glass chrome tint
- **AND** the active tab and the address row SHALL paint the same semi-transparent black fill over that chrome surface
- **AND** inactive tabs SHALL paint semi-transparent grey fills
- **AND** the active tab SHALL read as clearly stronger than the inactive tabs
- **AND** chrome text and controls SHALL remain at or above the readable contrast of the active theme

### Requirement: Graceful degradation and diagnostics

Glass SHALL degrade deterministically, and the host SHALL report the active backend and reason to every trusted renderer.

#### Scenario: Non-macOS platforms
- **WHEN** the app runs on Windows or Linux
- **THEN** no native glass SHALL be requested or reported as enabled
- **AND** the chrome and chat surfaces SHALL render with the existing opaque backgrounds

#### Scenario: Unsupported macOS version
- **WHEN** the app runs on macOS without `NSGlassEffectView`
- **THEN** the app SHALL use the classic `NSVisualEffectView` blur material when glass is enabled
- **AND** the reported backend SHALL identify the classic material

#### Scenario: Reduce Transparency
- **WHEN** the macOS Reduce Transparency accessibility setting is enabled
- **THEN** glass SHALL be treated as unavailable
- **AND** the chrome and chat surfaces SHALL render opaque

#### Scenario: Fullscreen
- **WHEN** the main window enters native fullscreen
- **THEN** glass regions SHALL be removed and reported as disabled
- **WHEN** the window leaves fullscreen
- **THEN** glass regions SHALL be restored

#### Scenario: Disabled by diagnostics
- **WHEN** glass is disabled through the runtime diagnostic switch
- **THEN** no native glass region SHALL be created
- **AND** the UI SHALL render with the existing opaque surfaces
- **AND** the glass state SHALL report `enabled: false` with a reason

### Requirement: Clear Liquid Glass style

On macOS 26 or later, when glass is enabled, every native glass region SHALL use the clear Liquid Glass style rather than the default regular style. The chrome tints SHALL be tuned so the desktop backdrop remains perceptible through the title band, toolbar, and chat canvas, while chrome text and controls keep the legibility guaranteed by the readability requirement.

#### Scenario: Clear style on launch

- **WHEN** the desktop app launches on macOS 26 or later with glass enabled
- **THEN** the title band, toolbar, docked chat canvas, and floating chat window SHALL render over the clear glass style
- **AND** desktop backdrop color and coarse detail SHALL remain perceptible through those regions
- **AND** the reported glass state SHALL identify the clear style

#### Scenario: Chrome legibility over a busy wallpaper

- **WHEN** a high-contrast wallpaper sits behind the window while the clear style is active
- **THEN** tab titles, address text, and toolbar controls SHALL remain legible in both themes
- **AND** the chrome tint SHALL provide the contrast backing the clear material does not

#### Scenario: Theme changes keep the clear style

- **WHEN** the user forces light or dark, or the system appearance changes while the theme mode is `system`
- **THEN** the material SHALL remain clear and the chrome tint SHALL follow the resolved theme
- **AND** chat content surfaces SHALL keep their high-opacity background

#### Scenario: Clear style unavailable

- **WHEN** the app runs on macOS without `NSGlassEffectView`
- **THEN** the classic visual-effect material SHALL render unchanged
- **AND** the reported glass state SHALL NOT claim the clear style

#### Scenario: Reduce Transparency or fullscreen

- **WHEN** Reduce Transparency is enabled or the window enters fullscreen
- **THEN** glass SHALL be treated as unavailable and surfaces SHALL render opaque
- **AND** no clear-style region SHALL remain on screen
