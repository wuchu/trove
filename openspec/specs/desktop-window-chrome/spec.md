# desktop-window-chrome Specification

## Purpose

Defines the macOS custom window chrome: a hidden native title bar with retained traffic lights, a full-width title band hosting the tab strip and the global Chat toggle, an always-visible address row, draggable regions, top-edge content layout, and fullscreen behavior.

## Requirements

### Requirement: Custom macOS window title bar

The desktop application SHALL create its main window with a custom macOS title bar that hides the native title bar while keeping the native traffic lights visible and functional.

#### Scenario: Create the main window on macOS
- **WHEN** the desktop app launches on macOS
- **THEN** the main window SHALL be created with `titleBarStyle: 'hiddenInset'`
- **AND** it SHALL set an explicit `trafficLightPosition`
- **AND** the native red/yellow/green window buttons SHALL remain visible and functional
- **AND** the window SHALL keep its native resize edges, shadow, and rounded corners

#### Scenario: Non-macOS fallback
- **WHEN** the app runs on a non-macOS platform
- **THEN** the window SHALL use the standard native frame
- **AND** custom window chrome SHALL be reported as inactive
- **AND** the title band SHALL render without the traffic-light reserved area

### Requirement: Full-width title band

The trusted chrome UI SHALL render a full-width title band at the top of the window, above all content, with a traffic-light reserved area at its leading edge. The band SHALL always host the tab strip and the global Chat toggle. A docked chat column SHALL begin below the band.

#### Scenario: Render the band

- **WHEN** the trusted chrome UI loads
- **THEN** it SHALL render a 44px-high title band spanning the full window width
- **AND** the band's leading 80px SHALL be reserved for the traffic lights and SHALL contain no interactive controls
- **AND** the content region SHALL begin below the band
- **AND** a docked chat column, when present, SHALL begin below the band

#### Scenario: Band contents per destination

- **WHEN** any tab is active
- **THEN** the band SHALL contain the tab strip, the new-tab control, and the global Chat toggle
- **AND** it SHALL NOT render a destination title or rail

#### Scenario: Traffic lights do not overlap app controls

- **WHEN** the window is shown on macOS
- **THEN** the native traffic lights SHALL remain within the reserved area
- **AND** no tab or interactive control SHALL be placed under the traffic lights

### Requirement: New-tab control adjacent to the tab strip

The title band's new-tab control SHALL sit immediately after the last tab instead of at the band's trailing edge, and SHALL use a borderless, Chrome-style circular hover treatment.

#### Scenario: Position next to the last tab

- **WHEN** the tabs fit within the title band
- **THEN** the new-tab control SHALL render immediately to the right of the last tab with a small gap
- **AND** the remaining width of the title band SHALL remain a window drag region
- **AND** the global Chat toggle SHALL remain at the trailing edge of the title band

#### Scenario: Borderless circular control

- **WHEN** the new-tab control is at rest
- **THEN** it SHALL render with no border and a transparent background
- **WHEN** the pointer hovers the control
- **THEN** it SHALL show a circular hover background and a brighter icon color
- **AND** it SHALL NOT add a border in any state

#### Scenario: Overflowing tabs

- **WHEN** the tabs exceed the available width of the tab strip
- **THEN** the tab list SHALL scroll horizontally
- **AND** the new-tab control SHALL remain visible outside the scrolling list at the tab strip's trailing edge

#### Scenario: New tab still opens

- **WHEN** the user activates the new-tab control
- **THEN** the application SHALL open a new tab showing `trove://start/`

### Requirement: Window dragging from the title band

The title band SHALL act as the window drag region, while interactive controls inside it remain clickable.

#### Scenario: Drag the window
- **WHEN** the user presses and drags on a non-interactive area of the title band
- **THEN** the window SHALL move

#### Scenario: Interactive controls remain clickable
- **WHEN** the user clicks a tab, the new-tab button, the Chat toggle, or any input inside the band
- **THEN** the control SHALL receive the click instead of starting a window drag

#### Scenario: Double-click zoom
- **WHEN** the user double-clicks a non-interactive area of the title band
- **THEN** the window SHALL perform the platform's double-click title-bar action

### Requirement: Chrome layout above content

Content views SHALL be laid out from below the title band, not below a native title bar. The address row SHALL always be present below the title band. A docked chat column SHALL occupy the right edge below the title band; a floating chat sidecar SHALL NOT occupy window layout space. While the chat is docked, the toolbar row SHALL end at the docked chat column's left edge so no toolbar control is rendered beneath the chat.

#### Scenario: Content top on Home

- **WHEN** a page or internal tab is active
- **THEN** the toolbar SHALL start immediately below the title band
- **AND** the active content view SHALL start below the title band and the address row (96px from the window top)

#### Scenario: Content top on a section

- **WHEN** an internal page tab is active
- **THEN** the internal page view SHALL start 96px from the window top
- **AND** it SHALL NOT reclaim the address row

#### Scenario: Docked chat top

- **WHEN** the chat is docked and open
- **THEN** the chat column SHALL start immediately below the title band
- **AND** it SHALL extend to the window's bottom edge
- **AND** it SHALL be 400px wide

#### Scenario: Docked chat leaves the toolbar unobstructed

- **WHEN** the chat is docked and open
- **THEN** the toolbar row SHALL span from the window's leading edge to the docked chat column's left edge
- **AND** the address field, navigation controls, zoom controls, find bar, and Capture toggle SHALL render fully within the toolbar row and remain clickable
- **AND** no toolbar control SHALL be painted beneath or behind the docked chat column

#### Scenario: Toolbar trailing edge follows the dock

- **WHEN** the chat moves between docked and floating, or between docked and closed
- **THEN** the toolbar's trailing edge SHALL follow the docked chat column's left edge while docked
- **AND** it SHALL extend to the window's right edge when the chat is floating or closed
- **AND** the title band SHALL remain full-width in every presentation

#### Scenario: Capture panel top

- **WHEN** the Capture panel is open on a page tab
- **THEN** it SHALL start below the title band and the address row (96px from the window top)
- **AND** it SHALL extend to the window's bottom edge

#### Scenario: Resize

- **WHEN** the window is resized, the Chat panel is toggled, or the Capture panel is toggled
- **THEN** the content, docked chat, and right capture-panel bounds SHALL be recomputed from the same layout rules
- **AND** the toolbar's trailing inset SHALL track the docked chat column's left edge while the chat is docked
- **AND** a floating chat sidecar's bounds SHALL be resynchronized without changing the window layout
- **AND** the title band SHALL continue to span the full window width

### Requirement: Fullscreen title band

The application SHALL collapse the traffic-light reserved area while the window is in native fullscreen.

#### Scenario: Enter native fullscreen
- **WHEN** the window enters native fullscreen
- **THEN** the chrome UI SHALL be notified of the fullscreen state
- **AND** the traffic-light reserved area SHALL collapse
- **AND** the title band's content SHALL begin at the window's leading edge

#### Scenario: Leave native fullscreen
- **WHEN** the window leaves native fullscreen
- **THEN** the traffic-light reserved area SHALL be restored

#### Scenario: Initial state
- **WHEN** the trusted chrome UI loads
- **THEN** it SHALL receive the current fullscreen and custom-title-bar state before the user interacts with the title band

### Requirement: Borderless global Chat toggle

The global Chat toggle at the title band's trailing edge SHALL render without a border and without a resting fill. Hovering it SHALL apply a soft rounded highlight and a brighter icon; while the chat is open it SHALL show a persistent selected fill. The toggle SHALL NOT render a border in any state. Its position, hit area, clickability distinct from the drag region, and open/close behavior SHALL remain unchanged.

#### Scenario: Rest state

- **WHEN** the Chat toggle renders at rest
- **THEN** it SHALL show no border and no resting fill
- **AND** its icon SHALL use the muted foreground color
- **AND** its position and hit area SHALL be unchanged

#### Scenario: Hover feedback

- **WHEN** the pointer hovers the Chat toggle
- **THEN** it SHALL show a rounded highlight background
- **AND** its icon SHALL switch to the primary foreground color
- **AND** it SHALL NOT add a border

#### Scenario: Open state

- **WHEN** the chat is open
- **THEN** the Chat toggle SHALL show a persistent selected fill distinct from the hover highlight
- **AND** its icon SHALL use the primary foreground color
- **AND** the selected fill SHALL remain while the toggle is hovered
- **AND** it SHALL NOT add a border

#### Scenario: Glass and opaque fallbacks

- **WHEN** native glass is active
- **THEN** the toggle SHALL stay transparent over the chrome tint at rest and SHALL keep the hover and selected fills
- **WHEN** glass is unavailable or reduced transparency is requested
- **THEN** the same borderless resting, hover, and selected treatments SHALL apply

### Requirement: Translucent tab chips

The tab strip SHALL render page and internal tabs as bottom-anchored translucent chips with rounded top corners. The active tab SHALL paint the same semi-transparent black fill as the address row band over the same chrome field, so the two composite to the same color; inactive tabs SHALL paint a semi-transparent grey fill with theme-muted ink. Hover SHALL stack a translucent interactive fill over the chip.

#### Scenario: Active tab chip

- **WHEN** any tab is active
- **THEN** it SHALL be bottom-anchored with rounded top corners and square bottom corners
- **AND** it SHALL paint the same semi-transparent black fill as the address row band over the same chrome field
- **AND** it SHALL composite to the same color as the address row band
- **AND** its title, icons, and controls SHALL use light ink
- **AND** it SHALL have no border, outline, or shadow
- **AND** the title band SHALL NOT render a separator line between the tab strip and the toolbar row

#### Scenario: Address row band

- **WHEN** the address row renders
- **THEN** it SHALL paint the semi-transparent black address band with light navigation and tool controls
- **AND** the active tab SHALL paint the same fill
- **AND** the address capsule, find bar, permission badge, and tools control SHALL render above it with their existing geometry

#### Scenario: Inactive tab chips

- **WHEN** a tab is not active
- **THEN** it SHALL paint a semi-transparent grey fill with theme-muted ink
- **AND** a hairline divider SHALL separate adjacent inactive chips
- **AND** the divider SHALL NOT render next to the active or hovered chip

#### Scenario: Hovered inactive tabs

- **WHEN** the pointer hovers an inactive chip
- **THEN** it SHALL show a translucent interactive fill stacked over the chip and brighten its ink
- **AND** the hover fill SHALL remain visible over glass and opaque chrome surfaces

#### Scenario: Close affordance

- **WHEN** a closable tab is active, hovered, or contains keyboard focus
- **THEN** its close control SHALL be visible and legible on the chip fill
- **WHEN** a closable tab is inactive, unhovered, and unfocused
- **THEN** its close control SHALL be visually hidden without changing the tab's layout
- **AND** middle-clicking the tab SHALL still close it

#### Scenario: Internal tabs share the chip treatment

- **WHEN** an internal tab renders in the strip
- **THEN** it SHALL use the same geometry, active and inactive fills, hover, and close affordance rules as a page tab

#### Scenario: Glass and opaque parity

- **WHEN** the tab strip and address row render over glass or over the opaque chrome surface
- **THEN** the same chip fills, address band, and inks SHALL apply
- **AND** the chrome surface SHALL remain visible around and behind the chips and the band

### Requirement: Borderless toolbar navigation controls

The toolbar's back, forward, and reload controls SHALL render without borders or filled backgrounds, SHALL keep their existing hit areas, and SHALL form a tighter cluster than the remaining toolbar controls. On an internal tab, back and forward SHALL be disabled while that tab's own navigation history has no entries.

#### Scenario: Resting appearance

- **WHEN** the toolbar renders
- **THEN** back, forward, and reload SHALL show no border and a transparent background

#### Scenario: Hover and disabled states

- **WHEN** an enabled navigation control is hovered
- **THEN** it SHALL show a soft rounded hover background and a brighter icon color
- **AND** it SHALL NOT add a border
- **WHEN** a navigation control is disabled
- **THEN** it SHALL remain muted without a border

#### Scenario: Compact spacing

- **WHEN** the three navigation controls render
- **THEN** their inter-control gap SHALL be 2px, tighter than the standard 8px gap between toolbar groups

#### Scenario: Internal tab history

- **WHEN** an internal tab has no earlier entry in its own navigation history
- **THEN** back SHALL be disabled
- **AND** navigating between internal routes SHALL enable back once history exists
