# Spec Delta

## MODIFIED Requirements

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
