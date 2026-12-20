# Spec Delta

## MODIFIED Requirements

### Requirement: View composition

The application SHALL compose its main window from an opaque content backdrop view, a trusted chrome view (full-width title band with the tab strip and the always-visible address row), one content view per tab (page or internal), a trusted capture overlay view, and a trusted omnibox suggestion overlay view, and SHALL keep only one content view visible at a time. The permission bubble SHALL be presented in its own trusted floating window instead of as a child view of the main window.

#### Scenario: Create the standard views

- **WHEN** the browser window is created
- **THEN** the application SHALL create an opaque backdrop view beneath the chrome view and all content views, covering the content rectangle below the address row and stopping at the docked chat column's left edge on the right
- **AND** the backdrop color SHALL follow the resolved application theme
- **AND** the application SHALL create a trusted chrome view using the application UI partition
- **AND** the chrome view SHALL render the title band at the window's top edge and SHALL NOT host the Copilot chat
- **AND** it SHALL create at least one tab content view using the partition of that tab's kind
- **AND** internal tab views SHALL be created when their route opens, using the trusted application partition
- **AND** the capture overlay, omnibox suggestion overlay, chat host, and the permission bubble's floating window SHALL be created on demand using the trusted application UI partition

#### Scenario: Resize the window

- **WHEN** the window is resized or a Chat/Capture panel is toggled
- **THEN** the application SHALL recompute the backdrop, active content view, capture overlay, omnibox suggestion overlay, and permission bubble window position from the active tab kind, panel state, and address-field rectangle
- **AND** when the chat is floating, the backdrop and content view SHALL NOT reserve chat width
- **AND** when the chat is docked, the backdrop and content view SHALL reserve 400px on the right

#### Scenario: Switch between page tabs and sections

- **WHEN** the user activates any tab
- **THEN** the application SHALL hide the previous content view and reveal the requested view
- **AND** the requested view SHALL have been attached the first time it was displayed and SHALL NOT be removed from and re-added by the switch
- **AND** the hidden view SHALL retain its state
- **AND** an open capture overlay SHALL remain visible only while the active tab is a page tab
- **AND** the omnibox suggestion overlay and permission bubble SHALL be hidden when the active tab is internal

#### Scenario: Replace a tab's view at a trust boundary

- **WHEN** a tab navigates across the page/internal boundary
- **THEN** the application SHALL attach the replacement view below the overlays, hide the previous view, and destroy the previous view's web contents
- **AND** the tab SHALL keep its identity and position in the strip

### Requirement: Permission bubble renders above content without owning the page

The permission bubble SHALL be presented in its own borderless floating window attached above the main window and positioned directly below the address field. Showing the bubble SHALL NOT raise the chrome view, resize or hide page content, or capture pointer input outside the bubble's rectangle. While the toolbar tools menu is open, the bubble SHALL be hidden and SHALL reappear afterwards if its request is still pending and its tab is active.

#### Scenario: Interact with the page outside the bubble

- **WHEN** the bubble is visible and the user interacts with page content outside the bubble rectangle
- **THEN** the page SHALL receive the interaction normally

#### Scenario: Stacking with panels

- **WHEN** the bubble is visible while the Capture panel or a docked Chat column is shown
- **THEN** the bubble SHALL render above those surfaces
- **AND** those surfaces SHALL remain visible around the bubble

#### Scenario: Reposition with layout changes

- **WHEN** the window is resized, the navigation rail is toggled, or a Chat/Capture panel is toggled while the bubble is visible
- **THEN** the application SHALL recompute the bubble window position from the address field's current rectangle
- **AND** the bubble SHALL remain aligned below the field

#### Scenario: Follow the window

- **WHEN** the main window is moved or dragged while the bubble is visible
- **THEN** the bubble window SHALL follow the main window without drifting from its anchor
- **AND** it SHALL remain above the main window's content

#### Scenario: Extend past the window edge

- **WHEN** the measured bubble height exceeds the space below the address field inside the window
- **THEN** the bubble SHALL be allowed to extend beyond the main window's bottom edge instead of being clipped

#### Scenario: System shadow

- **WHEN** the bubble window is visible
- **THEN** it SHALL render with a system window shadow
- **AND** the page and chrome beneath it SHALL remain visible around the bubble

#### Scenario: Tools menu takes the foreground

- **WHEN** the user opens the toolbar tools menu while the bubble is visible
- **THEN** the bubble SHALL hide
- **AND** it SHALL reappear after the menu closes if the request is still pending

#### Scenario: Overlay load failure

- **WHEN** the floating bubble window cannot be created or loaded
- **THEN** the application SHALL log the failure and keep the request pending
- **AND** the page SHALL remain usable
- **AND** a subsequent request SHALL retry creating the bubble

### Requirement: Tools menu renders above content

The toolbar tools menu SHALL be presented as a native macOS menu by the window server, rendered above the active page or internal page, the Capture panel, and a docked Chat column. Opening or closing the tools menu SHALL NOT raise or re-layer the trusted chrome surface.

#### Scenario: Open over an opaque web page

- **WHEN** the user opens the tools menu while the active page shows opaque web content
- **THEN** the full menu SHALL render above the page without clipping or occlusion
- **AND** the page SHALL remain visible around the menu
- **AND** every menu item SHALL be clickable on the first click

#### Scenario: Open with the Capture panel or docked Chat visible

- **WHEN** the Capture panel is open or the Chat is docked, and the user opens the tools menu
- **THEN** the menu SHALL render above those surfaces
- **AND** those surfaces SHALL remain visible around the menu

#### Scenario: Dismiss the tools menu

- **WHEN** the user chooses an item, presses Escape, or clicks outside the menu
- **THEN** the menu SHALL close
- **AND** subsequent pointer input SHALL reach the active content without an extra click

### Requirement: Transparent chrome surface without repaint flashes

The trusted chrome surface SHALL render transparent outside the regions it paints itself (title band, address row, and modal layers) at all times, not only while a chrome popover is open. Opening or closing the native tools menu SHALL NOT change view stacking, and opening or closing a chrome popover SHALL NOT produce a full-window flash of the chrome surface background.

#### Scenario: Open the tools menu over an opaque page

- **WHEN** the user opens the tools menu while the active page shows opaque web content
- **THEN** the window SHALL NOT flash a full-window surface color
- **AND** the page SHALL remain visible around the menu
- **AND** the menu SHALL still render above the active content

#### Scenario: Rest state transparency

- **WHEN** no chrome popover is open
- **THEN** the chrome surface SHALL remain transparent outside its painted regions
- **AND** the title band and address row SHALL paint their own theme backgrounds
- **AND** the transparent area SHALL be backed by the content backdrop or by trusted page, internal page, Capture, or docked Chat views so no uncomposited or desktop-exposing surface is visible

#### Scenario: Modal backdrop stays opaque

- **WHEN** a permission or confirmation dialog is shown above the active page
- **THEN** the dialog layer SHALL paint an opaque panel-colored backdrop beneath its scrim
- **AND** the page SHALL NOT be visible through the backdrop

### Requirement: Toolbar tools menu

The toolbar SHALL group find and zoom actions into a single native tools menu instead of inline controls.

#### Scenario: Open the tools menu

- **WHEN** the user opens the toolbar tools menu
- **THEN** it SHALL list 页内查找, 缩小, 重置缩放 with the current zoom percentage, and 放大 in that order
- **AND** each item SHALL show its keyboard shortcut
- **AND** the menu SHALL support keyboard navigation with the arrow keys

#### Scenario: Open find from the tools menu

- **WHEN** the user chooses 页内查找
- **THEN** the find bar SHALL open with its input focused
- **AND** find SHALL work on page and internal tabs

#### Scenario: Change zoom from the tools menu

- **WHEN** the user chooses 缩小, 重置缩放, or 放大
- **THEN** the active tab's zoom SHALL change exactly as the corresponding keyboard shortcut does
