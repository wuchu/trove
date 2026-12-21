# desktop-browser-shell Specification

## Purpose
The desktop application is a single BaseWindow composing a trusted chrome view (title band with
the tab strip, toolbar, global chat column, modals), page-tab views and trusted internal-page tab
views, and a capture overlay shown only for page tabs. Only one content view is attached at a
time.

## Requirements

### Requirement: Single-window application shell

The desktop application SHALL launch one main browser window containing the trusted application UI and one active page content view, and MAY additionally create one chat sidecar window (or one docked chat view) for the Copilot surface. The chat host SHALL NOT be a second browser window and SHALL NOT host page content.

#### Scenario: Launch the application
- **WHEN** the application starts
- **THEN** it SHALL show one main browser window with the application UI and a content area
- **AND** the content area MAY show a start page or remain blank
- **AND** the chat sidecar or docked chat view SHALL be restored only according to the persisted chat state

#### Scenario: Application UI remains usable without a page
- **WHEN** no web page is loaded
- **THEN** the application UI SHALL remain interactive
- **AND** the user SHALL be able to open a URL or the media library
- **AND** the chat surface SHALL remain usable

#### Scenario: Chat host lifecycle
- **WHEN** the chat is opened for the first time in a session
- **THEN** the application SHALL create the chat window or docked chat view on demand
- **AND** closing the chat SHALL NOT close the main window
- **AND** closing the main window SHALL close the chat host

### Requirement: View composition

The application SHALL compose its main window from an opaque content backdrop view, a trusted chrome view (full-width title band with the tab strip and the always-visible address row), one content view per tab (page or internal), a trusted capture overlay view, a trusted omnibox suggestion overlay view, and a trusted permission bubble overlay view, and SHALL keep only one content view visible at a time. Content views SHALL be attached the first time they are displayed and MAY remain attached while hidden, so that switching tabs never requires removing and re-adding the target view. The Copilot surface SHALL be composed separately as a trusted chat window or a trusted docked chat view.

#### Scenario: Create the standard views

- **WHEN** the browser window is created
- **THEN** the application SHALL create an opaque backdrop view beneath the chrome view and all content views, covering the content rectangle below the address row and stopping at the docked chat column's left edge on the right
- **AND** the backdrop color SHALL follow the resolved application theme
- **AND** the application SHALL create a trusted chrome view using the application UI partition
- **AND** the chrome view SHALL render the title band at the window's top edge and SHALL NOT host the Copilot chat
- **AND** it SHALL create at least one tab content view using the partition of that tab's kind
- **AND** internal tab views SHALL be created when their route opens, using the trusted application partition
- **AND** the capture overlay, omnibox suggestion overlay, permission bubble overlay, and chat host SHALL be created on demand using the trusted application UI partition

#### Scenario: Resize the window

- **WHEN** the window is resized or a Chat/Capture panel is toggled
- **THEN** the application SHALL recompute the backdrop, active content view, capture overlay, omnibox suggestion overlay, and permission bubble overlay bounds from the active tab kind, panel state, and address-field rectangle
- **AND** when the chat is floating, the backdrop and content view SHALL NOT reserve chat width
- **AND** when the chat is docked, the backdrop and content view SHALL reserve 400px on the right

#### Scenario: Switch between page tabs and sections

- **WHEN** the user activates any tab
- **THEN** the application SHALL hide the previous content view and reveal the requested view
- **AND** the requested view SHALL have been attached the first time it was displayed and SHALL NOT be removed from and re-added by the switch
- **AND** the hidden view SHALL retain its state
- **AND** an open capture overlay SHALL remain visible only while the active tab is a page tab
- **AND** the omnibox suggestion and permission bubble overlays SHALL be hidden when the active tab is internal

#### Scenario: Replace a tab's view at a trust boundary

- **WHEN** a tab navigates across the page/internal boundary
- **THEN** the application SHALL attach the replacement view below the overlays, hide the previous view, and destroy the previous view's web contents
- **AND** the tab SHALL keep its identity and position in the strip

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

### Requirement: Navigation identity and controls

The application SHALL keep the address bar in sync with the active tab for every tab kind. For a page tab it SHALL display the committed web URL, or `about:blank` when no web URL is committed. For an internal tab it SHALL display the canonical `trove://` route. It SHALL resolve user submissions into a URL, a search query, or an internal route, and SHALL keep the address bar, omnibox suggestion overlay, and page-history controls available for every tab.

#### Scenario: Page navigates

- **WHEN** the active page tab finishes a navigation to web content
- **THEN** the address bar SHALL show the committed URL
- **AND** the application UI SHALL show the page title when available

#### Scenario: Blank or start page identity

- **WHEN** the active page tab has no committed web URL
- **THEN** the address bar SHALL show `about:blank`

#### Scenario: Internal page identity

- **WHEN** the active tab is an internal page
- **THEN** the address bar SHALL show that page's canonical `trove://` route
- **AND** the page title SHALL follow the localized route title

#### Scenario: User submits a URL

- **WHEN** the user enters an address and confirms while a page tab is active
- **THEN** the active tab SHALL navigate to that address

#### Scenario: User submits an internal route

- **WHEN** the user enters a `trove://` route and confirms
- **THEN** the active tab SHALL become an internal tab showing that route
- **AND** the address bar SHALL show the canonical route

#### Scenario: User submits `about:blank`

- **WHEN** the user enters `about:blank` and confirms
- **THEN** the tab SHALL show the start page
- **AND** the application SHALL NOT report a blocked or unsupported address

#### Scenario: User submits a search phrase

- **WHEN** the user enters a value that does not resolve to a URL or internal route and confirms
- **THEN** the active tab SHALL navigate to the configured search engine's results for that value

#### Scenario: Suggestion overlay on Home

- **WHEN** the address field is focused and suggestions are available
- **THEN** the omnibox suggestion overlay SHALL appear below the address field
- **AND** the active content view bounds SHALL remain unchanged

#### Scenario: A non-Home section is active

- **WHEN** the active tab is an internal page
- **THEN** the address bar, omnibox suggestion overlay, page-history controls, and tab strip SHALL remain shown
- **AND** the internal page SHALL own its own in-page controls

### Requirement: Web downloads use the platform save dialog

The desktop application SHALL NOT maintain an in-application download manager, download list, or download history. Downloads initiated by web content, including link downloads, context-menu save actions, and `webContents.downloadURL`, SHALL use the platform save dialog and SHALL NOT be recorded in application state.

#### Scenario: Page initiates a download

- **WHEN** a page view initiates a file download
- **THEN** the application SHALL present the platform save dialog
- **AND** the selected file SHALL be written to the chosen path
- **AND** cancelling the dialog SHALL leave no file and no download entry

#### Scenario: Context-menu save action

- **WHEN** the user chooses 保存图片 or 保存媒体 from a page context menu
- **THEN** the application SHALL present the platform save dialog for the media URL
- **AND** it SHALL NOT add an entry to any application download list

#### Scenario: No download destination in the rail

- **WHEN** the user inspects the navigation rail
- **THEN** 下载 SHALL NOT be presented as a destination

### Requirement: Untrusted content isolation

Page views SHALL render untrusted sites with sandboxing and context isolation enabled and without Node.js integration. A page view MAY load one app-approved content preload whose only purpose is the credential autofill affordance and its narrow, sender-verified IPC; that preload SHALL expose no page-world API. Internal tab views MAY use the trusted app preload and SHALL be restricted to application-owned `trove://` routes.

#### Scenario: Create a page content view

- **WHEN** the application creates a page content view
- **THEN** the view SHALL run with sandboxing and context isolation enabled
- **AND** it SHALL NOT have Node.js integration or the webview tag enabled
- **AND** any preload SHALL be the app-approved credential preload only

#### Scenario: Create a section view

- **WHEN** the application creates an internal tab
- **THEN** it SHALL use the trusted app partition and app-approved preload
- **AND** it SHALL NOT navigate to arbitrary web URLs

#### Scenario: Site attempts privileged access

- **WHEN** a site in a page view attempts to access Node.js or the general application IPC bridge
- **THEN** the access SHALL fail
- **AND** the only reachable IPC SHALL be the credential preload's narrow, sender-verified channels

#### Scenario: Page content navigates to an internal route

- **WHEN** a page view attempts to navigate to a `trove://` address
- **THEN** the page view SHALL NOT load the internal page
- **AND** the application SHALL open that route in a new internal tab

### Requirement: Popup and new-window handling

The application SHALL control how pages open new windows and SHALL NOT create a Node-enabled window from page content.

#### Scenario: Page requests a popup

- **WHEN** a page requests a new window
- **THEN** the application SHALL either open the request in a new page tab or deny it
- **AND** it SHALL NOT create a window with Node.js integration

#### Scenario: Popup targets an internal route

- **WHEN** a page requests a window for a `trove://` address
- **THEN** the application SHALL deny the window request
- **AND** it MAY instead open the route in a new internal tab

#### Scenario: Page attempts to attach a webview

- **WHEN** a page attempts to attach a webview element
- **THEN** the application SHALL deny the attachment

### Requirement: View lifecycle and shortcuts

The application SHALL support hiding and revealing tab views without losing state, SHALL keep hidden tab views alive, SHALL destroy a tab's view when that tab is closed, SHALL replace a closed sole tab with a start-page tab, and SHALL keep application shortcuts available while a content view has focus.

#### Scenario: AI-owned page tab runs in the background

- **WHEN** the copilot controls a page tab that is not active
- **THEN** that tab's content view SHALL remain alive while hidden
- **AND** the user SHALL be able to activate it later without reloading the page

#### Scenario: Section view remains alive

- **WHEN** the user switches to another tab
- **THEN** the internal tab's view SHALL remain alive while hidden
- **AND** returning to it SHALL NOT reload the page

#### Scenario: Close a page tab

- **WHEN** a page or internal tab is closed
- **THEN** the application SHALL destroy its webContents
- **AND** backend work SHALL continue as defined by `desktop-internal-pages`

#### Scenario: Close the sole content page tab

- **WHEN** the only tab does not show the start page
- **THEN** closing it SHALL open a new start-page tab and make it active

#### Scenario: Sole start-page tab

- **WHEN** the only tab shows the start page
- **THEN** the tab SHALL NOT offer a close control
- **AND** close shortcuts SHALL leave it open

#### Scenario: Page has keyboard focus

- **WHEN** a content view has keyboard focus and the user presses an application shortcut
- **THEN** the application SHALL handle the shortcut before the page consumes it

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

### Requirement: Capture panel header

The Capture panel SHALL keep its title and Start/Stop controls in a header pinned to the top of the panel. Scrolling the panel content SHALL NOT move the header out of view, and the header SHALL stay above the panel's gallery, candidates, and log while they scroll.

#### Scenario: Header stays while content scrolls

- **WHEN** the capture log or candidate list overflows and the user scrolls the panel
- **THEN** the title and Start/Stop controls SHALL remain visible at the top of the panel
- **AND** the scrolled content SHALL pass beneath the header

#### Scenario: Header at any panel width

- **WHEN** the panel is at its minimum or maximum width
- **THEN** the header controls SHALL stay fully visible and clickable without horizontal overflow

### Requirement: Tools menu renders above content

While the toolbar tools menu is open, the trusted chrome surface SHALL be layered above the active page or internal page, the Capture panel, and a docked Chat column, and the chrome background outside its own controls SHALL be transparent so the covered content remains visible around the menu.

#### Scenario: Open over an opaque web page

- **WHEN** the user opens the tools menu while the active page shows opaque web content
- **THEN** the full menu SHALL render above the page without clipping or occlusion
- **AND** the page SHALL remain visible around the menu
- **AND** every menu item SHALL be clickable

#### Scenario: Open with the Capture panel or docked Chat visible

- **WHEN** the Capture panel is open or the Chat is docked, and the user opens the tools menu
- **THEN** the menu SHALL render above those surfaces
- **AND** those surfaces SHALL remain visible around the menu

#### Scenario: Dismiss the tools menu

- **WHEN** the user chooses an item, presses Escape, or clicks outside the menu
- **THEN** the menu SHALL close
- **AND** the content views SHALL be restored above the chrome surface
- **AND** subsequent pointer input SHALL reach the active content

### Requirement: Capture activity indicator

The toolbar Capture toggle SHALL render as a red status dot instead of an icon. The dot SHALL blink while the active page tab has an active capture session and SHALL remain static otherwise, including when only other tabs are capturing. Clicking the dot SHALL toggle the Capture panel.

#### Scenario: The active tab is being captured

- **WHEN** a capture session is active for the active page tab
- **THEN** the dot SHALL show a repeating blink animation
- **AND** the control title SHALL indicate that capture is active

#### Scenario: Capture is idle or stopped

- **WHEN** no capture session is active for the active page tab, or its session has stopped
- **THEN** the dot SHALL render as a static red dot

#### Scenario: Capture belongs to another tab

- **WHEN** capture sessions are active only on other tabs
- **THEN** the dot SHALL render as a static red dot
- **AND** the tab strip SHALL identify the capturing tabs

#### Scenario: Toggle the Capture panel from the dot

- **WHEN** the user clicks the dot while a page tab is active
- **THEN** the Capture panel SHALL collapse or expand
- **AND** the dot's capture-state indication SHALL NOT change because of the click

#### Scenario: Chrome surface reload while capturing

- **WHEN** the chrome surface reloads while a capture session is active for the active tab
- **THEN** the dot SHALL show the blinking state again once the surface is ready

#### Scenario: Reduced motion

- **WHEN** the user prefers reduced motion
- **THEN** the dot SHALL NOT blink
- **AND** it SHALL still distinguish the active-capture state from the idle state

### Requirement: Transparent chrome surface without repaint flashes

The trusted chrome surface SHALL render transparent outside the regions it paints itself (title band, address row, and modal layers) at all times, not only while the tools menu is open. Opening or closing the tools menu SHALL change view stacking only and SHALL NOT produce a full-window flash of the chrome surface background.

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

### Requirement: Gap-free content presentation

The window SHALL NOT expose the desktop through the content rectangle during launch, tab switching, or trust-boundary view replacement. The content backdrop SHALL be present before any renderer paints, content views SHALL have a transparent view background until their document paints, and revealing a content view SHALL NOT require destroying its compositor surface.

#### Scenario: Cold start with glass active

- **WHEN** the application launches with native glass active
- **THEN** the content rectangle SHALL show the theme-colored backdrop from the first visible frame
- **AND** no frame of the launch sequence SHALL show the desktop through the content rectangle or the chrome bands
- **AND** the window SHALL become visible only after the chrome view has painted

#### Scenario: Page-tab switch

- **WHEN** the user activates a tab that was displayed before
- **THEN** the previous view SHALL be hidden and the requested view revealed without removing and re-adding it
- **AND** the requested view's last painted frame SHALL appear without an intervening transparent or surface-colored frame
- **AND** while a newly created tab is still loading, the content rectangle SHALL show the backdrop instead of the desktop

#### Scenario: First section visit

- **WHEN** the user opens an internal route for the first time
- **THEN** the content rectangle SHALL show the backdrop until the page document paints
- **AND** no intermediate frame SHALL show the desktop

#### Scenario: Repeated section switch

- **WHEN** the user switches between internal tabs
- **THEN** the destination SHALL appear without a desktop-exposing or full-surface flash
- **AND** the destination view SHALL NOT be recreated

#### Scenario: Trust-boundary replacement

- **WHEN** a tab's view is replaced at the page/internal boundary
- **THEN** the backdrop SHALL cover the content rectangle until the replacement paints
- **AND** no frame SHALL show the previous document after the replacement is committed

#### Scenario: Overlays survive a switch

- **WHEN** a tab switch happens while the Capture panel, omnibox suggestions, or docked Chat is present
- **THEN** each of those surfaces SHALL remain above the active content view after the switch
- **AND** the backdrop SHALL NOT paint over the docked Chat column's glass region

#### Scenario: Theme change

- **WHEN** the resolved theme changes while the window is open
- **THEN** the content backdrop SHALL update to the matching theme surface color
- **AND** no stale light or dark backdrop SHALL remain visible in the content rectangle

#### Scenario: Opaque fallback

- **WHEN** glass is inactive (non-macOS, fullscreen, Reduce Transparency, or the disable switch)
- **THEN** the same gap-free presentation SHALL apply
- **AND** the backdrop color SHALL match the opaque window background

### Requirement: Per-tab capture indicators

The shell SHALL indicate capture activity on the capturing tab.

#### Scenario: Tab strip indicator

- **WHEN** a page tab has an active capture session
- **THEN** that tab's entry in the tab strip SHALL show a capture indicator
- **AND** tabs without an active session SHALL NOT show it
- **AND** internal tabs SHALL NOT show a capture indicator

#### Scenario: Global background-capture badge

- **WHEN** one or more tabs are capturing while a non-capturing tab is active
- **THEN** the tab strip SHALL mark every capturing tab
- **AND** no separate global capture badge SHALL be shown elsewhere

#### Scenario: Badge activation

- **WHEN** the user activates a capturing tab
- **THEN** that tab SHALL become active
- **AND** no capture session SHALL be stopped

#### Scenario: Badge disappears at zero

- **WHEN** the last capturing tab stops or closes
- **THEN** no tab SHALL show a capture indicator

### Requirement: Toolbar tools menu

The toolbar SHALL group find and zoom controls into a single tools menu instead of inline controls. The menu SHALL render in its own always-on-top overlay panel anchored under the 更多 control, so its items stay clickable above any page content.

#### Scenario: Open the tools menu

- **WHEN** the user opens the toolbar tools menu
- **THEN** it SHALL list 页内查找, 缩小, 放大, 重置缩放 with the current zoom percentage, in that order
- **AND** each find or zoom item SHALL show its keyboard shortcut
- **AND** the menu SHALL appear as an overlay above the page area with real mouse clicks landing on its items

#### Scenario: Open find from the tools menu

- **WHEN** the user chooses 页内查找
- **THEN** the find bar SHALL open with its input focused
- **AND** find SHALL work on page and internal tabs

#### Scenario: Change zoom from the tools menu

- **WHEN** the user chooses 缩小, 重置缩放, or 放大
- **THEN** the active tab's zoom SHALL change exactly as the corresponding keyboard shortcut does

#### Scenario: Close the tools menu

- **WHEN** the user chooses an item, presses Escape, clicks outside the menu, switches tabs, or the active page starts navigating
- **THEN** the menu overlay SHALL close and page interaction SHALL resume normally

### Requirement: Toolbar trailing controls

The toolbar SHALL place the Capture activity indicator immediately before the tools trigger, and the tools trigger SHALL be the trailing-most toolbar control, aligned to the toolbar row's trailing edge.

#### Scenario: Trailing order

- **WHEN** the toolbar renders at any window width
- **THEN** the Capture activity indicator SHALL appear immediately to the left of the 更多 trigger
- **AND** the 更多 trigger SHALL be the last control in the row with no control after it
- **AND** the address field SHALL absorb the remaining width

#### Scenario: Docked Chat trailing edge

- **WHEN** the Chat is docked and the toolbar renders
- **THEN** the 更多 trigger SHALL sit at the toolbar row's trailing edge, which ends at the docked Chat column

### Requirement: Window teardown completes despite destroyed objects

When the main window closes, the application SHALL complete cleanup of every owned surface (capture overlay, hover preview, omnibox, permission bubbles, chat sidecar, tab-view ownership, glass resources) even if one cleanup step fails on an already-destroyed object, and SHALL NOT surface an uncaught-exception dialog during normal window close or application quit.

#### Scenario: Close window with hover preview attached

- **WHEN** the user closes the window while a link hover-preview overlay is attached
- **THEN** the application SHALL destroy the hover-preview contents without throwing
- **AND** no error dialog SHALL appear

#### Scenario: One teardown step failure does not skip the rest

- **WHEN** any single teardown step for an overlay or view fails
- **THEN** the application SHALL continue with all remaining teardown steps
- **AND** it SHALL release omnibox, capture, and overlay module state so a subsequently created window starts clean

#### Scenario: Quit from the dock or menu bar

- **WHEN** the user quits the application while the window is open
- **THEN** the shutdown SHALL complete without an uncaught-exception dialog
- **AND** it SHALL NOT leave helper views or native overlays alive after the window is destroyed

#### Scenario: Stale window reference after close

- **WHEN** any retained reference queries attachment or overlay state after the window has been destroyed
- **THEN** the query SHALL return a safe negative result instead of throwing

### Requirement: State publishing is quiesced during quit

Once application shutdown begins tearing down persistent storage, the shell SHALL stop publishing tab, copilot, and window state, and SHALL NOT query history or chat storage from asynchronous web content events. Quitting SHALL therefore complete without an uncaught-exception dialog caused by closed storage.

#### Scenario: Late tab event after storage teardown

- **GIVEN** the application is quitting and its chat/history storage has been closed
- **WHEN** an asynchronous WebContents event (such as a stopped load or destroyed view) fires a state publish
- **THEN** the publish SHALL be ignored without querying storage
- **AND** no error dialog SHALL appear

#### Scenario: Copilot state reads during quit

- **WHEN** a copilot state broadcast is requested after quit-time storage teardown started
- **THEN** the broadcast SHALL be skipped
- **AND** chat storage SHALL not be read

#### Scenario: Publishing stays live before teardown

- **GIVEN** the user pressed quit but storage teardown has not started
- **WHEN** tabs or page loads update while shutdown work is still running
- **THEN** state publishing SHALL continue normally
