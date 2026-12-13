# Spec Delta

## MODIFIED Requirements

### Requirement: View composition

The application SHALL compose its main window from an opaque content backdrop view, a trusted chrome view (full-width title band, left navigation rail, and Home toolbar), page content views, trusted section views, a trusted capture overlay view, a trusted omnibox suggestion overlay view, and a trusted permission bubble overlay view, and SHALL keep only one content view visible at a time. Content views SHALL be attached the first time they are displayed and MAY remain attached while hidden, so that switching content never requires removing and re-adding the target view. The Copilot surface SHALL be composed separately as a trusted chat window or a trusted docked chat `WebContentsView`, not as a column inside the chrome view.

#### Scenario: Create the standard views

- **WHEN** the browser window is created
- **THEN** the application SHALL create an opaque backdrop view beneath the chrome view and all content views, covering the content rectangle from the title band down, inset by the navigation rail on the left and stopping at the docked chat column's left edge on the right
- **AND** the backdrop color SHALL follow the resolved application theme
- **AND** the application SHALL create a trusted chrome view using the application UI partition
- **AND** the chrome view SHALL render the title band at the window's top edge and SHALL NOT host the Copilot chat
- **AND** it SHALL create at least one page content view using the shared web partition
- **AND** section views SHALL be created on demand the first time a navigation destination is opened, using the trusted app partition
- **AND** the capture overlay view SHALL be created on demand using the trusted application UI partition
- **AND** the omnibox suggestion overlay view SHALL be prepared before first use using the trusted application UI partition and reused for subsequent suggestions
- **AND** the permission bubble overlay view SHALL be prepared before first use using the trusted application UI partition and reused for subsequent requests
- **AND** the chat host SHALL be created on demand using the trusted application UI partition

#### Scenario: Resize the window

- **WHEN** the window is resized, the navigation rail is collapsed or expanded, or a Chat/Capture panel is toggled
- **THEN** the application SHALL recompute the backdrop, active content view, capture overlay, omnibox suggestion overlay, and permission bubble overlay bounds from the current destination, rail state, panel state, and address-field rectangle
- **AND** when the chat is floating, the backdrop and content view SHALL NOT reserve chat width
- **AND** when the chat is docked, the backdrop and content view SHALL reserve 400px on the right

#### Scenario: Switch between page tabs and sections

- **WHEN** the user activates a page tab while Home is active, or selects a non-Home destination in the rail
- **THEN** the application SHALL hide the previous content view and reveal the requested view
- **AND** the requested view SHALL have been attached the first time it was displayed and SHALL NOT be removed from and re-added to the window by the switch
- **AND** the hidden view SHALL retain its state
- **AND** an open capture overlay SHALL remain above the newly revealed content view and SHALL be shown only while Home is active
- **AND** the omnibox suggestion overlay SHALL be hidden while a non-Home destination is active
- **AND** the permission bubble overlay SHALL be hidden while a non-Home destination is active

## ADDED Requirements

### Requirement: Permission bubble renders above content without owning the page

The permission bubble SHALL render in its own trusted overlay view positioned directly below the address field and above the active page, the Capture panel, and a docked Chat column. Showing the bubble SHALL NOT raise the chrome view, resize or hide page content, or capture pointer input outside the bubble's rectangle. While the toolbar tools menu is open, the bubble SHALL be hidden and SHALL reappear afterwards if its request is still pending and its tab is active.

#### Scenario: Interact with the page outside the bubble

- **WHEN** the bubble is visible and the user interacts with page content outside the bubble rectangle
- **THEN** the page SHALL receive the interaction normally

#### Scenario: Stacking with panels

- **WHEN** the bubble is visible while the Capture panel or a docked Chat column is shown
- **THEN** the bubble SHALL render above those surfaces
- **AND** those surfaces SHALL remain visible around the bubble

#### Scenario: Reposition with layout changes

- **WHEN** the window is resized, the navigation rail is toggled, or a Chat/Capture panel is toggled while the bubble is visible
- **THEN** the application SHALL recompute the bubble bounds from the address field's current rectangle
- **AND** the bubble SHALL remain aligned below the field

#### Scenario: Tools menu takes the foreground

- **WHEN** the user opens the toolbar tools menu while the bubble is visible
- **THEN** the bubble SHALL hide
- **AND** it SHALL reappear after the menu closes if the request is still pending

#### Scenario: Overlay load failure

- **WHEN** the permission bubble overlay cannot be loaded
- **THEN** the application SHALL log the failure and keep the request pending
- **AND** the page SHALL remain usable
- **AND** a subsequent request SHALL retry creating the overlay
