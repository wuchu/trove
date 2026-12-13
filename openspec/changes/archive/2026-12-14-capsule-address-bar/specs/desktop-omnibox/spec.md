# Spec Delta

## ADDED Requirements

### Requirement: Capsule address input surfaces

The Home address field and the start page hero search field SHALL render as capsules whose ends are semicircles, with a corner radius of at least half the field height rather than a small fixed radius or a literal elliptical 50%. Existing focus, disabled, permission-padding, and glass-state colors SHALL follow the capsule outline, and the permission badge SHALL remain fully inside the field's curved trailing end.

#### Scenario: Home address field renders as a capsule

- **WHEN** the Home toolbar renders at any window width or zoom level
- **THEN** the address field SHALL show semicircular left and right ends
- **AND** its corner radius SHALL be at least half its rendered height
- **AND** it SHALL NOT render as an ellipse or with small square-cornered rounding

#### Scenario: Start page search field matches

- **WHEN** the start page renders
- **THEN** its hero search field SHALL use the same capsule ends as the Home address field

#### Scenario: Permission badge stays inside the capsule

- **WHEN** a pending permission request shows the toolbar badge inside the address field
- **THEN** the badge SHALL sit fully inside the curved trailing end without crossing the arc
- **AND** the address text SHALL keep clear of the badge

#### Scenario: Focus and disabled states follow the capsule outline

- **WHEN** the address field is focused, or disabled controls of the same shape are shown
- **THEN** the focus or disabled color SHALL apply to the capsule outline
- **AND** no square corner edges SHALL appear in any state
