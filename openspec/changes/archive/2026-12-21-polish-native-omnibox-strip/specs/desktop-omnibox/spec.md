# Spec Delta

## MODIFIED Requirements

### Requirement: Suggestion overlay view

The application SHALL present address-bar suggestions in either a native macOS suggestion strip (when the native list is available) or a dedicated trusted overlay view (fallback). Either surface SHALL appear directly below the address field, paint above page content, affect only its own rectangle, and leave the page content view's bounds unchanged.

#### Scenario: Show suggestions

- **WHEN** the address field is focused and suggestions are available
- **THEN** the application SHALL show the suggestion surface below the field
- **AND** it SHALL paint above the page content view
- **AND** the page content SHALL remain at its current bounds

#### Scenario: Page interaction outside the overlay

- **WHEN** the surface is visible and the user interacts with page content outside it
- **THEN** the page content SHALL receive the interaction normally
- **AND** the address-editing session SHALL end and the surface SHALL hide

#### Scenario: Reposition

- **WHEN** the window is resized, the navigation rail is toggled, or the Chat panel is toggled while the surface is visible
- **THEN** the application SHALL recompute the surface bounds from the address field's current rectangle
- **AND** the surface SHALL remain aligned below the field

#### Scenario: Follow window move

- **WHEN** the user drags the main window while the suggestion surface is visible
- **THEN** the surface SHALL move together with the window
- **AND** it SHALL keep its position directly below the address field throughout the drag

#### Scenario: Stacking with the capture panel

- **WHEN** the capture overlay and the suggestion surface are both visible
- **THEN** the suggestion surface SHALL remain above the capture overlay

#### Scenario: Hide suggestions

- **WHEN** the address field loses focus to a user interaction outside the chrome, the user presses Escape, the user submits or selects a suggestion, the active tab or section changes, the window loses focus, or no suggestions remain
- **THEN** the application SHALL hide the suggestion surface

#### Scenario: Page lifecycle does not dismiss suggestions

- **WHEN** the overlay is visible and the active page starts loading, restarts its loading indication, redirects, commits a navigation, or updates its title without any user interaction
- **THEN** the application SHALL keep the overlay visible
- **AND** it SHALL keep the address draft unchanged

#### Scenario: Page-restored focus does not dismiss suggestions

- **WHEN** the overlay is visible and the active page script calls `window.focus()` or autofocuses its content during a load
- **THEN** the application SHALL NOT dismiss the overlay
- **AND** keyboard input SHALL continue to edit the address draft

#### Scenario: Overlay load failure

- **WHEN** the trusted overlay view cannot be loaded
- **THEN** the application SHALL log the failure and hide the surface
- **AND** address-bar navigation and search SHALL continue to work

## ADDED Requirements

### Requirement: Native suggestion strip interaction

When the native suggestion strip is the active surface, it SHALL render each suggestion with its title, optional subtitle, and kind label, and it SHALL provide pointer hover and press feedback without taking keyboard focus from the address field.

#### Scenario: Hover highlight

- **WHEN** the pointer moves over a suggestion row
- **THEN** that row SHALL highlight
- **AND** moving the pointer off the strip SHALL clear the hover highlight

#### Scenario: Hover does not steal keyboard

- **WHEN** the pointer hovers over the strip
- **THEN** the address field SHALL keep keyboard ownership

#### Scenario: Press feedback

- **WHEN** the user presses the pointer on a suggestion row
- **THEN** that row SHALL show a pressed highlight
- **AND** the application SHALL NOT accept the suggestion yet

#### Scenario: Activate on release

- **WHEN** the pointer is released inside the row that was pressed
- **THEN** the application SHALL accept that suggestion
- **AND** the strip SHALL hide

#### Scenario: Cancel on release outside

- **WHEN** the pointer is released outside the pressed row
- **THEN** the application SHALL clear the pressed highlight
- **AND** it SHALL NOT accept a suggestion

### Requirement: Suggestion surface transitions

The suggestion surface SHALL transition its appearance and height instead of snapping, and it SHALL coalesce rapid updates so typing does not produce one animation per keystroke.

#### Scenario: Fade in

- **WHEN** the surface becomes visible
- **THEN** it SHALL fade in over a short duration
- **AND** it SHALL NOT show a fully opaque frame before the fade starts

#### Scenario: Fade out

- **WHEN** the surface hides
- **THEN** it SHALL fade out over a short duration before it is removed from display

#### Scenario: Row count change

- **WHEN** the number of suggestions changes while the surface is visible
- **THEN** the surface SHALL animate its height to the new row count
- **AND** rows SHALL keep their order from the top

#### Scenario: Rapid updates

- **WHEN** suggestions change several times within one animation window
- **THEN** the surface SHALL settle on the latest row count without visible flicker or oscillation

#### Scenario: Reopen while fading

- **WHEN** the surface is asked to show again before a fade-out completes
- **THEN** the fade-out SHALL be cancelled and the surface SHALL fade back in
