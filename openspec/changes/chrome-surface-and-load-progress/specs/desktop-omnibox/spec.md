# Spec Delta

## MODIFIED Requirements

### Requirement: Capsule address input surfaces

The Home address field and the start page hero search field SHALL render as capsules whose ends are semicircles, with a corner radius of at least half the field height rather than a small fixed radius or a literal elliptical 50%. The Home field SHALL be borderless in every state; its fill SHALL be the only shape edge, focus SHALL come from the surface and caret rather than a ring, and the permission badge SHALL remain fully inside the curved trailing end.

#### Scenario: Home address field renders as a capsule

- **WHEN** the Home toolbar renders at any window width or zoom level
- **THEN** the address field SHALL show semicircular left and right ends
- **AND** its corner radius SHALL be at least half its rendered height
- **AND** it SHALL render without a border, outline, or focus ring in every state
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
- **THEN** no border, outline, or focus ring SHALL render on the capsule
- **AND** the capsule fill SHALL remain the only shape edge
- **AND** no square corner edges SHALL appear in any state

## ADDED Requirements

### Requirement: Address-field load progress

While the active tab is loading, the address field SHALL display a subtle load-progress indication inside its capsule background. It SHALL reflect an estimated progress, advance monotonically, fade out when loading stops, never intercept pointer input or alter the draft, and update without tweening under reduced motion. Loads that follow one another within a short window SHALL read as one continuous indication.

#### Scenario: Progress starts with a navigation

- **WHEN** the user submits an address in the address bar or the active page starts loading
- **THEN** the capsule background SHALL show a faint accent wash growing from its leading end
- **AND** the wash SHALL advance as the navigation commits, the document becomes ready, and the main frame finishes loading

#### Scenario: Completion

- **WHEN** the active page stops loading
- **THEN** the wash SHALL fill and fade out without any layout shift
- **AND** the address text SHALL stay selectable and editable throughout

#### Scenario: Rapid consecutive loads present one bar

- **WHEN** the active tab stops loading and starts another load within the coalescing window
- **THEN** the progress indication SHALL remain visible
- **AND** it SHALL continue from its current extent instead of restarting from the first checkpoint
- **AND** the indication SHALL complete and fade exactly once, when the tab has stayed quiet for the window

#### Scenario: New load after the coalescing window

- **WHEN** the active tab starts loading after the coalescing window has elapsed with no load in between
- **THEN** the progress indication SHALL restart from the first checkpoint

#### Scenario: Tab switch resets the indication

- **WHEN** the user activates a different tab
- **THEN** the coalescing state SHALL NOT carry over to the newly active tab's load

#### Scenario: Failure or supersession

- **WHEN** a load fails, is aborted, or is replaced by another navigation
- **THEN** the wash SHALL complete or fade out without remaining partially filled
- **AND** the failure SHALL still be reported by the existing error surface

#### Scenario: Internal tabs

- **WHEN** the active tab is an internal `trove://` page still loading
- **THEN** the same progress indication SHALL appear

#### Scenario: Editing during a load

- **WHEN** the user is editing the address while the active page loads
- **THEN** the progress indication SHALL continue without rewriting, re-selecting, or eliding the draft

#### Scenario: Background tab loads

- **WHEN** a background tab loads while another tab is active
- **THEN** the address-field indication SHALL remain tied to the active tab only
- **AND** the loading background tab SHALL keep its existing tab-spinner indication

#### Scenario: Reduced motion

- **WHEN** the operating system prefers reduced motion
- **THEN** the indication SHALL update its extent without tweening or fading

#### Scenario: No progress without a load

- **WHEN** the active tab is idle
- **THEN** the capsule background SHALL show no progress indication
