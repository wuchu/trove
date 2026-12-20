# Spec Delta

## MODIFIED Requirements

### Requirement: Collapsible side panels

The application SHALL provide a global Chat surface controlled by a Chat toggle at the trailing edge of the title band, and a right Capture panel that exists only while a page tab is active and is controlled from the toolbar. The Capture panel SHALL be a single global dock whose content is the active page tab's capture state; it SHALL re-target when the active page tab changes and SHALL be hidden while an internal tab is active. The Chat surface SHALL float as a sidecar window in windowed mode, except when it is docked because the window is fullscreen or there is insufficient space to its right. In floating mode the Chat surface SHALL NOT resize the content view. In docked mode the Chat surface SHALL occupy a 400px right column and SHALL resize the content view by 400px. The Capture panel SHALL start below the address row, SHALL use a persisted preferred width of 320 pixels by default, SHALL be resized by dragging a divider on its leading edge, SHALL keep a minimum width of 280 pixels, SHALL NOT reduce the page content view below 480 pixels while the window leaves room for both, SHALL resize the page content view by the same width, and SHALL sit immediately left of the docked Chat column when docked or extend to the window's right edge when the Chat surface is floating. The Chat and Capture states, including the Capture panel's preferred width, SHALL persist across restarts.

#### Scenario: Default layout

- **WHEN** the application starts
- **THEN** the Chat surface SHALL be open
- **AND** the right Capture panel SHALL be collapsed

#### Scenario: Toggle the Chat surface while floating

- **WHEN** the user activates the Chat toggle in the title band while the chat floats
- **THEN** the sidecar window SHALL open or close
- **AND** the content region of the active tab SHALL NOT change width

#### Scenario: Toggle the Chat surface while docked

- **WHEN** the user activates the Chat toggle in the title band while the chat is docked
- **THEN** the docked column SHALL collapse or expand
- **AND** the content region of the active tab SHALL expand or contract by 400px

#### Scenario: Toggle the Capture panel

- **WHEN** the user activates the Capture toggle while a page tab is active
- **THEN** the right Capture panel SHALL collapse or expand
- **AND** the page content view SHALL contract/expand by the panel width
- **AND** the expanded panel SHALL remain anchored to the right edge of the content area

#### Scenario: Internal tab hides the capture panel

- **WHEN** the active tab is an internal page
- **THEN** the Capture panel SHALL be hidden and the Capture toggle SHALL be unavailable
- **AND** the panel's open state SHALL be preserved for the next page tab

#### Scenario: Capture panel sits between the page and a docked Chat

- **WHEN** the Chat is docked and the Capture panel is open
- **THEN** the Capture panel SHALL occupy the rightmost strip of the content region equal to its current width
- **AND** the Chat column SHALL remain immediately to its right
- **AND** a hairline divider SHALL separate the two columns so they read as distinct panels on the shared glass surface
- **AND** neither panel SHALL overlap the page view

#### Scenario: Capture panel fills the edge when the Chat is floating or closed

- **WHEN** the Chat is floating or closed and the Capture panel is open
- **THEN** the Capture panel SHALL extend from the content top to the window's right edge

#### Scenario: Drag the Capture panel divider

- **WHEN** the user drags the divider on the panel's leading edge
- **THEN** the panel SHALL follow the pointer horizontally while the drag is active
- **AND** the page content view SHALL contract or expand by the same amount
- **AND** the panel's right edge SHALL stay anchored to the docked Chat column or the window edge
- **AND** releasing the pointer SHALL persist the resulting width as the preferred width

#### Scenario: Divider respects width bounds

- **WHEN** the user drags the divider beyond a bound
- **THEN** the panel width SHALL stop at 280 pixels on the narrow side
- **AND** it SHALL stop before the page content view shrinks below 480 pixels, or at 720 pixels, whichever is smaller
- **AND** when the window is too narrow for both floors, the panel SHALL keep its minimum width and the page content view SHALL take the remainder

#### Scenario: Reset the Capture panel width

- **WHEN** the user double-clicks the divider
- **THEN** the panel width SHALL return to 320 pixels and that width SHALL be persisted

#### Scenario: Window resize preserves the preferred width

- **WHEN** the window shrinks so the preferred width no longer fits
- **THEN** the panel SHALL render at the largest width the bounds allow without changing the persisted preferred width
- **AND** when the window widens again the panel SHALL return to the preferred width

#### Scenario: Capture panel stays above content and below modals

- **WHEN** the capture panel is open and the active page tab changes or a permission/confirm modal is raised
- **THEN** the panel SHALL remain above the active page view during normal browsing
- **AND** the panel SHALL render below a permission/confirm modal while the modal is visible

#### Scenario: Active tab change re-targets the panel

- **WHEN** the active page tab changes while the Capture panel is open
- **THEN** the panel SHALL render the newly active tab's capture state, candidates, and summary
- **AND** it SHALL NOT render the previous tab's counters, events, or candidates
- **AND** every tab's session SHALL continue independently

#### Scenario: Persist panel and rail state

- **WHEN** the application restarts
- **THEN** the last open/closed state of the Chat surface and the Capture panel SHALL be restored
- **AND** the Capture panel's preferred width SHALL be restored

## ADDED Requirements

### Requirement: Capture panel header

The Capture panel SHALL keep its title and Start/Stop controls in a header pinned to the top of the panel. Scrolling the panel content SHALL NOT move the header out of view, and the header SHALL stay above the panel's gallery, candidates, and log while they scroll.

#### Scenario: Header stays while content scrolls

- **WHEN** the capture log or candidate list overflows and the user scrolls the panel
- **THEN** the title and Start/Stop controls SHALL remain visible at the top of the panel
- **AND** the scrolled content SHALL pass beneath the header

#### Scenario: Header at any panel width

- **WHEN** the panel is at its minimum or maximum width
- **THEN** the header controls SHALL stay fully visible and clickable without horizontal overflow
