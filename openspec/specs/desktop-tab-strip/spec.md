# Desktop Tab Strip Specification

## Purpose

Governs how the Home page-tab strip identifies each open page — favicon, loading, audio,
connection, and title fallback — how the strip sizes and animates its tabs, and how the user
reaches a specific tab through keyboard shortcuts and the tab context menu.

## Requirements

### Requirement: Tab identity state

The tab state broadcast to the trusted chrome view SHALL carry, for every page tab, a favicon URL,
an audible flag, a muted flag, a secure-connection flag, and the URL the tab is currently
navigating to, in addition to the existing title, URL, loading, history, active, closable, owner,
and capture fields.

The identity slot shows one state at a time, with precedence: error, loading, non-secure marker,
favicon, host tile, application tile.

#### Scenario: Site provides an icon

- **WHEN** a loaded page declares one or more favicon URLs and no higher-priority slot state applies
- **THEN** the tab state for that page SHALL carry the first renderable URL
- **AND** the strip SHALL show it instead of a placeholder

#### Scenario: Icon arrives after navigation commits

- **WHEN** a page declares its favicon after the title has already arrived
- **THEN** the tab state SHALL be re-published with the icon without waiting for another navigation
- **AND** the displayed title SHALL NOT change as a side effect

#### Scenario: Agent-owned tab

- **WHEN** an AI-owned tab loads a page that declares an icon and plays audio
- **THEN** that tab's state SHALL carry the same identity fields as a user-owned tab
- **AND** the agent badge SHALL remain distinguishable from the identity slots

### Requirement: Favicon fallback

When a tab has no renderable favicon the strip SHALL derive a placeholder from the tab's host
domain so that every tab keeps a stable identity slot.

#### Scenario: Icon fetch fails or is absent

- **WHEN** a page declares no favicon, or every declared favicon fails to load
- **THEN** the tab SHALL render a placeholder derived from the domain's first character
- **AND** the placeholder SHALL be stable for repeated renders of the same domain

#### Scenario: Tab shows the start page

- **WHEN** a tab is showing the built-in start page or has no committed URL
- **THEN** the tab SHALL render the application identity placeholder rather than a domain placeholder

### Requirement: Loading indication

The strip SHALL indicate that a tab is loading inside its identity slot, and SHALL NOT indicate
loading by reducing the opacity of the tab title.

#### Scenario: Navigation in progress

- **WHEN** a tab is loading
- **THEN** its identity slot SHALL show an animated spinner
- **AND** its title SHALL render at full opacity

#### Scenario: Load finishes

- **WHEN** the tab stops loading
- **THEN** the spinner SHALL be replaced by the favicon or placeholder
- **AND** no layout shift SHALL occur in the tab

#### Scenario: Load fails

- **WHEN** a navigation fails and the tab enters its error state
- **THEN** the identity slot SHALL stop spinning and indicate the error state

### Requirement: Audio indication and muting

A tab whose page is producing audio SHALL show an audio indicator, and the user SHALL be able to
mute or unmute that tab from the strip without activating it.

#### Scenario: Page starts playing audio

- **WHEN** a tab's page becomes audible
- **THEN** the tab SHALL show an audio indicator
- **AND** the indicator SHALL remain while the tab is in the background

#### Scenario: Mute from the strip

- **WHEN** the user activates the audio control on a tab
- **THEN** that tab's page audio SHALL be muted
- **AND** the indicator SHALL reflect the muted state
- **AND** the tab SHALL NOT be activated as a side effect

#### Scenario: Muted tab keeps its state

- **WHEN** a muted tab navigates to another page
- **THEN** it SHALL remain muted

### Requirement: Title fallback shows the site

When a page supplies no usable title the strip SHALL show the page host instead of the generic
new-tab label, so that the tab remains identifiable.

#### Scenario: Untitled page

- **WHEN** a tab's committed page has an empty title
- **THEN** the tab SHALL display the URL host
- **AND** if the URL is unparseable it SHALL display the new-tab label

#### Scenario: Title arrives late

- **WHEN** the page later reports a title
- **THEN** the tab SHALL replace the host with that title

### Requirement: Connection security indication

The strip SHALL distinguish a tab whose committed page is served over an insecure scheme.

#### Scenario: Insecure page

- **WHEN** a tab's page is loaded over `http:` rather than a secure scheme
- **THEN** the tab SHALL show a non-secure connection marker in place of its favicon or tile
- **AND** secure pages SHALL show no warning marker

#### Scenario: Insecure page that declares an icon

- **WHEN** an `http:` page also declares a favicon
- **THEN** the strip SHALL still show the non-secure marker rather than the icon

### Requirement: Tab width adapts to the strip

Tab widths SHALL be computed from the number of visible tabs and the available strip width within
a defined minimum and maximum, instead of a single fixed width, so that a full strip remains
legible and an almost-empty strip does not leave a large dead region.

#### Scenario: Single tab

- **WHEN** one page tab is open
- **THEN** the tab SHALL render at the defined maximum width

#### Scenario: Many tabs

- **WHEN** the number of open tabs exceeds the width available in the strip
- **THEN** each tab SHALL shrink toward the defined minimum width
- **AND** the strip SHALL remain horizontally scrollable once the minimum is reached

#### Scenario: Agent tabs in the same strip

- **WHEN** user-owned and agent-owned tabs are open together
- **THEN** the width rule SHALL apply identically to both kinds

### Requirement: Tab strip motion

The strip SHALL animate tab appearance, activation, and hover using the project's motion tokens, and
SHALL suppress that motion when the platform requests reduced motion.

#### Scenario: Insert a tab

- **WHEN** a tab is added
- **THEN** the new tab SHALL animate in rather than appear at full opacity
- **AND** neighbouring tabs MAY reflow to their new width immediately

#### Scenario: Remove a tab

- **WHEN** a tab is closed
- **THEN** the remaining tabs SHALL settle at their new widths without a blank gap
- **AND** the strip SHALL NOT delay the removal to animate it

#### Scenario: Reduced motion is requested

- **WHEN** the operating system requests reduced motion
- **THEN** tab appearance and state transitions SHALL resolve without animation

#### Scenario: Active tab changes

- **WHEN** the user activates a different tab
- **THEN** the active indication SHALL transition rather than swap instantly
- **AND** the transition SHALL NOT move or resize page content

### Requirement: Tab shortcuts independent of focus

The application SHALL handle page-tab shortcuts in the main process so that they behave the same
whether the chrome view, a web page, or a section view holds keyboard focus.

#### Scenario: Page has focus

- **WHEN** a web page holds keyboard focus and the user presses the new-tab shortcut
- **THEN** a new page tab SHALL be created and activated
- **AND** the web page SHALL NOT receive the key event

#### Scenario: Close shortcut on the sole start-page tab

- **WHEN** the only page tab shows the start page and the user presses the close-tab shortcut
- **THEN** the tab SHALL remain open
- **AND** the application window SHALL NOT close

#### Scenario: Close shortcut destroys only the tab

- **WHEN** the user presses the close-tab shortcut on a closable tab
- **THEN** that page tab SHALL close
- **AND** the application window SHALL stay open

### Requirement: Jump to tab by number

The application SHALL map the number keys to page-tab positions: digits 1-8 to the
corresponding tab and digit 9 to the last tab.

#### Scenario: Position exists

- **WHEN** the user presses the shortcut for position 3 and at least three page tabs are open
- **THEN** the third page tab SHALL become active
- **AND** focus SHALL follow the activated tab

#### Scenario: Position beyond the last tab

- **WHEN** the user presses the shortcut for a position with no tab
- **THEN** no tab SHALL be created
- **AND** the previously active tab SHALL remain active

### Requirement: Sequential tab traversal

The application SHALL let the user move to the next or previous page tab without depending on the
tab strip holding focus, and SHALL support arrow-key traversal while the strip has focus.

#### Scenario: Cycle forward past the last tab

- **WHEN** the user requests the next tab while the last tab is active
- **THEN** the first page tab SHALL become active

#### Scenario: Arrow navigation from the strip

- **WHEN** a tab in the strip has focus and the user presses the right-arrow key
- **THEN** the adjacent tab SHALL become active
- **AND** the selection SHALL stay inside the page tabs

### Requirement: Reopen a closed tab

The application SHALL keep a per-session stack of recently closed page tabs and SHALL restore the
most recent one on request.

#### Scenario: Reopen after closing a tab

- **WHEN** the user closes a page tab and then requests a reopen
- **THEN** a page tab SHALL be created for the closed tab's URL
- **AND** it SHALL become active

#### Scenario: Reopen after the session file limit

- **WHEN** more tabs have been closed than the stack retains
- **THEN** only the retained entries SHALL be recoverable
- **AND** the stack SHALL be discarded on application shutdown

#### Scenario: Agent tabs are not restorable

- **WHEN** an agent-owned tab closes
- **THEN** it SHALL NOT enter the reopen stack

### Requirement: Tab context menu

Right-clicking a tab, or activating its overflow control from the keyboard, SHALL open a menu of
tab operations that act on the right-clicked tab rather than on the active tab.

#### Scenario: Menu from a background tab

- **WHEN** the user right-clicks a tab that is not active
- **THEN** the menu SHALL open
- **AND** every action SHALL target that tab
- **AND** the active tab SHALL NOT change merely because the menu opened

#### Scenario: Close relative to the selected tab

- **WHEN** the user chooses close-others, close-to-the-left, or close-to-the-right
- **THEN** only the tabs relative to the selected tab SHALL close
- **AND** non-closable tabs SHALL be left open

#### Scenario: Duplicate a tab

- **WHEN** the user chooses duplicate
- **THEN** a new page tab SHALL open with the same URL immediately after the source tab
- **AND** the new tab SHALL become active

#### Scenario: Copy the tab address

- **WHEN** the user chooses copy-address
- **THEN** the tab's committed URL SHALL be placed on the clipboard
- **AND** no navigation SHALL occur
