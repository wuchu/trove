# Spec Delta

## REMOVED Requirements

### Requirement: Section status controls in the title band

**Reason**: The title band hosts only the tab strip, and multiple instances of the media library page would compete for one status widget.
**Migration**: The media library page renders its 媒体库/回收站 switch, counts, and connection state inside the page.

### Requirement: Title band separator clears the navigation rail

**Reason**: The navigation rail is removed, so there is no rail column for the separator to avoid.
**Migration**: The title band keeps a single full-width separator where the chrome design calls for one.

### Requirement: Chrome-style page tabs

**Reason**: The tab anatomy now applies to every tab kind, not only Home page tabs.
**Migration**: The same anatomy is specified under the added Chrome-style tabs requirement.

### Requirement: Borderless Home navigation controls

**Reason**: The toolbar is no longer Home-specific.
**Migration**: The same controls are specified under the added borderless toolbar navigation controls requirement.

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Chrome-style tabs

The tab strip SHALL follow Chrome's tab anatomy for page and internal tabs alike: bottom-anchored tabs with rounded top corners, an active tab sharing the toolbar surface, transparent inactive tabs with hairline separators, and a close affordance on the active, hovered, or focused tab. Glass SHALL render the tab-strip frame, toolbar, and active tab as distinct translucent tints; without glass they SHALL remain opaque.

#### Scenario: Active tab attaches to the toolbar

- **WHEN** any tab is active
- **THEN** the title band SHALL render on the tab-strip frame surface
- **AND** the active tab SHALL be bottom-anchored with rounded top corners and square bottom corners
- **AND** the active tab SHALL use the toolbar surface with no border, outline, or shadow
- **AND** the title band SHALL NOT render a separator line between the tab strip and the toolbar row
- **AND** when glass is active the toolbar surface tint SHALL remain distinguishable from the tab-strip frame tint

#### Scenario: Inactive and hovered tabs

- **WHEN** a tab is not active
- **THEN** it SHALL render transparent with no outline
- **AND** a hairline divider SHALL separate adjacent inactive tabs
- **AND** the divider SHALL NOT render next to the active or hovered tab
- **WHEN** the pointer hovers an inactive tab
- **THEN** the tab SHALL show a translucent fill with the same top-rounded shape and a brighter title
- **AND** the translucent fill SHALL remain visible over the glass material

#### Scenario: Close affordance

- **WHEN** a closable tab is active, hovered, or contains keyboard focus
- **THEN** its close control SHALL be visible
- **WHEN** a closable tab is inactive, unhovered, and unfocused
- **THEN** its close control SHALL be visually hidden without changing the tab's layout
- **AND** middle-clicking the tab SHALL still close it

#### Scenario: Internal tabs share the anatomy

- **WHEN** an internal tab renders in the strip
- **THEN** it SHALL use the same geometry, active attachment, hover, and close affordance rules as a page tab

#### Scenario: Opaque fallback preserves the tab anatomy

- **WHEN** glass is unavailable on the current platform, macOS version, or accessibility setting
- **THEN** the title band, toolbar, and active tab SHALL use their opaque surfaces
- **AND** the tab anatomy, separators, and close affordance SHALL behave exactly as before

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
