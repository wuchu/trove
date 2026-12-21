# Spec Delta

## MODIFIED Requirements

### Requirement: Suggestion overlay view

The application SHALL render address-bar suggestions in a dedicated trusted overlay view positioned directly below the address field and above page content. The overlay SHALL affect only its own rectangle: the page content view SHALL NOT be resized, repositioned, or hidden, and the chrome view SHALL NOT be raised or made transparent.

#### Scenario: Show suggestions

- **WHEN** the address field is focused and suggestions are available
- **THEN** the application SHALL show the omnibox overlay below the field
- **AND** the overlay SHALL paint above the page content view
- **AND** the page content SHALL remain at its current bounds

#### Scenario: Page interaction outside the overlay

- **WHEN** the overlay is visible and the user interacts with page content outside the overlay rectangle
- **THEN** the page content SHALL receive the interaction normally
- **AND** the address-editing session SHALL end and the overlay SHALL hide

#### Scenario: Reposition

- **WHEN** the window is resized, the navigation rail is toggled, or the Chat panel is toggled while the overlay is visible
- **THEN** the application SHALL recompute the overlay bounds from the address field's current rectangle
- **AND** the overlay SHALL remain aligned below the field

#### Scenario: Stacking with the capture panel

- **WHEN** the capture overlay and the omnibox overlay are both visible
- **THEN** the omnibox overlay SHALL remain above the capture overlay

#### Scenario: Hide suggestions

- **WHEN** the address field loses focus to a user interaction outside the chrome, the user presses Escape, the user submits or selects a suggestion, the active tab or section changes, the window loses focus, or no suggestions remain
- **THEN** the application SHALL hide the omnibox overlay

#### Scenario: Page lifecycle does not dismiss suggestions

- **WHEN** the overlay is visible and the active page starts loading, restarts its loading indication, redirects, commits a navigation, or updates its title without any user interaction
- **THEN** the application SHALL keep the overlay visible
- **AND** it SHALL keep the address draft unchanged

#### Scenario: Page-restored focus does not dismiss suggestions

- **WHEN** the overlay is visible and the active page script calls `window.focus()` or autofocuses its content during a load
- **THEN** the application SHALL NOT dismiss the overlay
- **AND** keyboard input SHALL continue to edit the address draft

#### Scenario: Overlay load failure

- **WHEN** the omnibox overlay cannot be loaded
- **THEN** the application SHALL log the failure and hide the overlay
- **AND** address-bar navigation and search SHALL continue to work

### Requirement: Address field display and editing

The application SHALL show the full committed URL while the address field is focused and a compact URL while it is blurred. Internal routes SHALL keep their `trove://` scheme in both states and SHALL lose only the trailing slash when blurred.

#### Scenario: Focus

- **WHEN** the address field receives focus
- **THEN** it SHALL show the full current URL or canonical internal route
- **AND** it SHALL select the entire value

#### Scenario: Blur

- **WHEN** the address field loses focus on a page tab
- **THEN** it SHALL show the URL without its scheme, leading `www.`, and trailing slash

#### Scenario: Blurred internal route

- **WHEN** an internal tab is active and the address field is blurred
- **THEN** the field SHALL show `trove://<route>` without the trailing slash
- **AND** it SHALL NOT hide the scheme

#### Scenario: Navigation while blurred

- **WHEN** the active tab navigates while the address field is not focused
- **THEN** the field SHALL update to the new elided URL or internal route

#### Scenario: Navigation while focused

- **WHEN** the active tab navigates while the address field is focused
- **THEN** the application SHALL NOT overwrite the user's draft
- **AND** the draft SHALL survive until the address-editing session ends

#### Scenario: Navigation during a page-driven focus change

- **WHEN** the active page's load lifecycle reports URL or title updates while the address-editing session is active, including moments when the page briefly takes focus
- **THEN** the field SHALL keep showing the user's draft
- **AND** it SHALL NOT visibly reset, elide, or re-populate mid-edit

#### Scenario: Draft after the session ends

- **WHEN** the address-editing session ends without submitting anything
- **THEN** the field SHALL show the elided form of the active tab's current committed URL

#### Scenario: Escape behavior

- **WHEN** the user presses Escape while focused with an edited draft
- **THEN** the field SHALL restore the full current URL or route and select it
- **AND** pressing Escape again SHALL blur the field

## ADDED Requirements

### Requirement: Address-editing session ownership

The application SHALL model address-bar editing as an explicit session owned by the chrome, so page activity cannot end it. A session starts when the address field receives focus or the address bar is focused by shortcut. It ends only on user intent: submit, suggestion acceptance, Escape, a real pointer or keyboard interaction with page content, tab or section change, or window deactivation.

#### Scenario: Session starts and shows suggestions

- **WHEN** the user focuses the address field while the active page is still loading
- **THEN** an address-editing session SHALL start
- **AND** suggestions SHALL stay available for the whole session even as the page continues to load

#### Scenario: Page-driven focus churn keeps the session

- **WHEN** the content view reports focus changes during a page load while a session is active
- **THEN** the session SHALL remain active
- **AND** subsequent keystrokes SHALL still edit the address draft

#### Scenario: User interaction with the page ends the session

- **WHEN** the user clicks or types into page content while a session is active
- **THEN** the session SHALL end on that user interaction
- **AND** the overlay SHALL hide
- **AND** the field SHALL return to the elided committed URL

#### Scenario: Brief chrome focus loss does not end the session

- **WHEN** the chrome momentarily loses focus to its own suggestion overlay and regains it
- **THEN** the session SHALL continue
- **AND** the drafted value and suggestions SHALL be preserved
