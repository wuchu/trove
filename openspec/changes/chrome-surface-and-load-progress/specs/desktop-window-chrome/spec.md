# Spec Delta

## REMOVED Requirements

### Requirement: Chrome-style tabs

**Reason**: Replaced by explicit translucent tab chips. The active tab no longer shares the toolbar surface; the chip fills carry the tab hierarchy in both glass and opaque modes.

**Migration**: The new requirement below preserves bottom-anchored rounded-top chips, the no-separator rule, hairline separators between inactive tabs, hover behavior, the close affordance, and internal-tab parity.

## ADDED Requirements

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
