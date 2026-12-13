# Spec Delta

## MODIFIED Requirements

### Requirement: Native macOS glass material

On macOS 26 or later, when glass is enabled, the trusted desktop application SHALL render the title band, toolbar row, docked chat column, and floating chat window over a native `NSGlassEffectView` material placed below the web content views. The material SHALL show the desktop backdrop through transparent renderer canvases, SHALL NOT intercept pointer input, and SHALL leave native traffic lights, drag regions, resize edges, window shadow, and window corners functional.

#### Scenario: Apply glass on launch

- **WHEN** the desktop app launches on macOS 26 or later with glass enabled
- **THEN** the title band and toolbar SHALL render over native glass
- **AND** the native traffic lights SHALL remain visible and functional within the reserved area
- **AND** pressing and dragging a non-interactive part of the title band SHALL still move the window
- **AND** interactive controls in the band and toolbar SHALL still receive clicks instead of starting a drag

#### Scenario: Floating chat glass

- **WHEN** the Copilot chat is floating as a sidecar window
- **THEN** the sidecar window SHALL render over a full-window glass region with rounded corners
- **AND** the chat renderer canvas SHALL be transparent so the material is visible

#### Scenario: Docked chat glass

- **WHEN** the Copilot chat is docked
- **THEN** the docked chat column SHALL render over a glass region that matches its layout rectangle
- **AND** page and internal page content SHALL NOT be covered by that region

#### Scenario: Material does not intercept input

- **WHEN** any glass region is present
- **THEN** pointer input SHALL reach the chrome, chat, or active content view above it
- **AND** the glass layer SHALL NOT add a hit target of its own

### Requirement: Glass geometry follows layout

Glass regions SHALL be derived from the same layout model that positions the window chrome, and SHALL be updated whenever that layout changes.

#### Scenario: Window resize

- **WHEN** the window is resized, maximized, or restored
- **THEN** the title band, toolbar row, and docked chat regions SHALL match their new content rectangles
- **AND** no region SHALL overlap another region

#### Scenario: Navigation rail collapse or expand

- **WHEN** the chat toggles between docked and floating, or the window is resized
- **THEN** the title band, toolbar, and docked chat glass regions SHALL follow the new layout rectangles
- **AND** the toolbar region's trailing edge SHALL track the docked chat column's left edge

#### Scenario: Home-only toolbar region

- **WHEN** any tab is active
- **THEN** the toolbar glass region SHALL be present below the title band
- **AND** it SHALL remain present for internal page tabs as well

#### Scenario: Chat presentation change

- **WHEN** the chat switches between floating, docked, and off
- **THEN** the docked chat region SHALL be added, updated, or removed to match the presentation
- **AND** the floating chat window SHALL keep its own full-window glass region

### Requirement: Readable content over glass

Glass SHALL be limited to the chrome and canvas layer. Chat content surfaces SHALL retain a high-opacity content material so messages, approvals, the tool timeline, and the composer remain legible over any desktop backdrop.

#### Scenario: Busy wallpaper

- **WHEN** a high-contrast or detailed wallpaper is behind the window
- **THEN** chat messages, approval cards, tool timeline rows, and the composer SHALL keep a high-opacity background
- **AND** their text SHALL remain legible
- **AND** the glass canvas SHALL NOT reduce text contrast below the readable threshold of the active theme

#### Scenario: Surface distinction survives glass

- **WHEN** glass is enabled
- **THEN** the tab-strip frame, toolbar, and active tab surfaces SHALL remain visually distinguishable through their translucent tints
- **AND** the active tab SHALL still read as attached to the toolbar row
