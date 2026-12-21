# desktop-omnibox Specification

## Purpose

Provide Chrome-like address-bar behavior in the desktop toolbar: classify user input as a URL,
a search query, or a `trove://` route, suggest from open tabs (page and internal) and local
browsing history, autocomplete inline, support keyboard and mouse interaction, render suggestions
in a dedicated trusted overlay view, and persist browsing history locally on the device.

## Requirements

### Requirement: Omnibox input resolution

The application SHALL resolve address-bar submissions into a URL, a search query, or an internal `trove://` route. The default search engine SHALL be Google. The strict navigation allowlist used by security checks and agent tools SHALL remain `http(s)`-only and unchanged.

#### Scenario: Search phrase

- **WHEN** the user enters a phrase containing whitespace, such as `天气 北京`
- **THEN** the application SHALL navigate to the configured engine's search results for that phrase
- **AND** the query SHALL be URL-encoded

#### Scenario: Explicit URL

- **WHEN** the user enters a value with an `http://` or `https://` scheme
- **THEN** the application SHALL navigate to that URL

#### Scenario: Internal route

- **WHEN** the user enters `trove://library/` or `trove://settings`
- **THEN** the active tab SHALL become an internal tab showing the canonical route

#### Scenario: Bare hostname

- **WHEN** the user enters a value containing a dot and a plausible hostname, such as `example.com/path`
- **THEN** the application SHALL navigate to it using `https`

#### Scenario: Localhost and IP addresses

- **WHEN** the user enters `localhost:3000`, an IPv4 address, or an IPv6 literal, optionally with a port or path
- **THEN** the application SHALL navigate to it using `http`
- **AND** it SHALL NOT force `https`

#### Scenario: Blocked scheme

- **WHEN** the user enters a `javascript:`, `data:`, `file:`, or `vbscript:` value
- **THEN** the application SHALL reject it as an unsupported address
- **AND** it SHALL show a user-visible error
- **AND** it SHALL NOT load the value

#### Scenario: Unknown internal route

- **WHEN** the user enters a `trove://` value whose host is not a known route
- **THEN** the application SHALL show the internal not-found page
- **AND** it SHALL NOT perform a web search

#### Scenario: IME composition

- **WHEN** the user presses Enter to confirm an input-method composition
- **THEN** the application SHALL keep the composed text in the field
- **AND** it SHALL NOT navigate, search, or query suggestions

#### Scenario: Force a URL

- **WHEN** the user submits a value with `Cmd+Enter` or `Ctrl+Enter`
- **THEN** the application SHALL treat the value as a URL
- **AND** it SHALL append `.com` when the host has no dot

#### Scenario: Open in a new tab

- **WHEN** the user submits a URL, search, or internal route with `Alt+Enter`
- **THEN** the application SHALL open the result in a new tab of the matching kind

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

### Requirement: Suggestions from open tabs and history

The application SHALL build suggestions from open tabs, including internal tabs, and persisted browsing history, ranked by match quality, visit frequency, typed count, and recency.

#### Scenario: Default action row

- **WHEN** the query resolves to a search
- **THEN** the first row SHALL offer `搜索 Google: <query>`
- **AND** when the query resolves to a URL, the first row SHALL offer `打开 <host>`
- **AND** when the query resolves to a known internal route, the first row SHALL offer to open that route
- **AND** with an empty query no default action row SHALL be shown

#### Scenario: Open tab suggestion

- **WHEN** an open tab's title or URL matches the query
- **THEN** the overlay SHALL show a tab suggestion
- **AND** accepting it SHALL activate the existing tab instead of navigating

#### Scenario: History suggestion

- **WHEN** a stored history entry's title, host, or URL matches the query
- **THEN** the overlay SHALL show a history suggestion with its title and URL

#### Scenario: Internal tab suggestion

- **WHEN** the query matches an internal tab or an internal route
- **THEN** the overlay SHALL show a suggestion labeled with the route's localized name and canonical URL

#### Scenario: Deduplication and limit

- **WHEN** the same URL appears as both an open tab and a history entry
- **THEN** the application SHALL show one row and prefer the tab suggestion
- **AND** the overlay SHALL show at most eight rows

#### Scenario: Empty query

- **WHEN** the address field is focused with an empty query
- **THEN** the overlay SHALL show up to three open tabs and five recent history entries

#### Scenario: No matches

- **WHEN** no tab or history entry matches a non-empty query
- **THEN** the overlay SHALL show only the default action row

### Requirement: Suggestion keyboard and mouse interaction

The application SHALL support Chrome-like suggestion interaction while the address field keeps keyboard focus and input-method ownership.

#### Scenario: Keyboard selection

- **WHEN** the overlay is visible and the user presses Down or Up
- **THEN** the selection SHALL move through the visible rows
- **AND** the overlay SHALL highlight the selected row

#### Scenario: Accept with Enter

- **WHEN** a row is selected and the user presses Enter
- **THEN** the application SHALL perform that row's action
- **AND** it SHALL hide the overlay before navigation state is published

#### Scenario: Accept inline completion with Tab

- **WHEN** an inline completion is available and the user presses Tab
- **THEN** the address field SHALL contain the completed value with the suffix selected
- **AND** the overlay SHALL update for the completed value

#### Scenario: Dismiss with Escape

- **WHEN** the overlay is visible and the user presses Escape
- **THEN** the application SHALL hide the overlay without navigating

#### Scenario: Mouse acceptance

- **WHEN** the user clicks a suggestion row
- **THEN** the application SHALL accept that row on the first click
- **AND** it SHALL hide the overlay

#### Scenario: Delete a history entry

- **WHEN** a history row is selected and the user presses Shift+Delete
- **THEN** the application SHALL remove that URL from history
- **AND** it SHALL refresh the suggestion list

#### Scenario: Blur coordination

- **WHEN** clicking a suggestion causes the address field to lose focus
- **THEN** the application SHALL delay closing long enough for the click to be accepted

### Requirement: Inline completion

The application SHALL inline-complete the address field from the highest-ranked URL or history suggestion when the typed text is a prefix of that suggestion's user-friendly URL form.

#### Scenario: Complete a URL

- **WHEN** the user types a prefix of a URL suggestion's user-friendly form
- **THEN** the field SHALL show the completed URL
- **AND** the completed suffix SHALL be selected so typing replaces it

#### Scenario: Do not complete searches

- **WHEN** the highest-ranked suggestion is a search action or a search query
- **THEN** the application SHALL NOT inline-complete the field

#### Scenario: Typing replaces completion

- **WHEN** an inline completion is selected and the user types another character
- **THEN** only the typed prefix SHALL be used for the next suggestion query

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

### Requirement: Browsing history persistence

The application SHALL persist browsing history locally in a dedicated SQLite database under the Electron `userData` directory. History SHALL remain on the device and SHALL NOT include page content.

#### Scenario: Record a navigation

- **WHEN** a user-owned page tab commits a main-frame `http(s)` navigation
- **THEN** the application SHALL record its URL, title when available, visit count, and last-visit time

#### Scenario: Record an internal page visit

- **WHEN** a user-owned internal tab commits a navigation to an internal route other than `trove://start/`
- **THEN** the application SHALL record its URL, title, visit count, and last-visit time

#### Scenario: Update a title

- **WHEN** a recorded page publishes a new title
- **THEN** the application SHALL update the stored title for that URL

#### Scenario: Typed count

- **WHEN** the user directly submits a URL or internal route through the address bar
- **THEN** the application SHALL increment that URL's typed count
- **AND** accepting a history or tab suggestion SHALL NOT increment it

#### Scenario: Exclusions

- **WHEN** the chrome, omnibox, capture, or chat surfaces load, a dev UI origin loads, `trove://start/` loads, a failed-load error page loads, or an agent-owned tab navigates
- **THEN** the application SHALL NOT record it in browsing history

#### Scenario: Bounded storage

- **WHEN** the history exceeds 5000 stored URLs
- **THEN** the application SHALL prune the least recently visited entries

#### Scenario: Delete and clear

- **WHEN** the user removes a history suggestion with Shift+Delete
- **THEN** that URL SHALL be deleted from the database
- **AND** when the user activates 清除浏览历史, all entries SHALL be deleted

#### Scenario: Storage failure

- **WHEN** the history database cannot be opened or written
- **THEN** the application SHALL log the failure
- **AND** address-bar navigation, search, and open-tab suggestions SHALL continue to work

### Requirement: Search engine preference

The application SHALL persist a search engine preference with Google as the default and SHALL use only validated `https` search templates.

#### Scenario: Default engine

- **WHEN** the application starts on a fresh or existing profile without a stored engine
- **THEN** the search engine SHALL be Google

#### Scenario: Change engine

- **WHEN** the user selects a different engine in the settings section
- **THEN** subsequent search submissions SHALL use that engine
- **AND** the choice SHALL persist across restarts

#### Scenario: Invalid stored engine

- **WHEN** the stored engine value is unknown or its template is not `https`
- **THEN** the application SHALL fall back to Google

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

### Requirement: Site security chip in the address field

For page tabs, the address field SHALL show a leading site chip inside the capsule that reflects the committed URL's security state: an `https` page SHALL show a secure indicator, and an `http` page SHALL show an insecure warning with the text 不安全. Internal tabs SHALL show no site chip. The chip SHALL reflect the committed URL only, not a pending navigation.

#### Scenario: Secure page

- **WHEN** the active page tab's committed URL uses `https`
- **THEN** the address field SHALL show a leading secure chip with an accessible name indicating a secure connection
- **AND** the chip SHALL sit inside the capsule's curved leading end before the address text

#### Scenario: Insecure page

- **WHEN** the active page tab's committed URL uses `http`
- **THEN** the chip SHALL show an insecure warning icon together with the text 不安全
- **AND** activating the chip SHALL explain that the connection is not encrypted

#### Scenario: Internal tab

- **WHEN** the active tab is an internal `trove://` tab
- **THEN** the address field SHALL NOT show a site chip

#### Scenario: Pending navigation does not change the chip

- **WHEN** the active page tab starts navigating to a URL but the navigation has not committed
- **THEN** the chip SHALL keep reflecting the committed URL's security state

#### Scenario: Open site information

- **WHEN** the user activates the site chip on a page tab
- **THEN** the application SHALL open the address-bar site information popover for the active tab's origin
- **AND** the suggestion overlay SHALL close and any address draft editing SHALL end

### Requirement: Zoom indicator chip in the address field

The address field SHALL show a trailing zoom chip inside the capsule whenever the active tab's zoom is not 100%, displaying the current percentage. Activating the chip SHALL open a non-modal zoom popover offering 缩小, 重置, and 放大 bound to the existing per-tab zoom behavior. The chip SHALL reflect the active tab's zoom after tab switches and SHALL hide when zoom returns to 100%.

#### Scenario: Visible when zoomed

- **WHEN** the active tab's zoom is not 100% and the address field is not focused
- **THEN** the address field SHALL show a trailing zoom chip with the current percentage

#### Scenario: Hidden at actual size

- **WHEN** the active tab's zoom is 100%
- **THEN** the address field SHALL NOT show a zoom chip

#### Scenario: Change zoom from the chip

- **WHEN** the user chooses 缩小, 重置, or 放大 in the zoom popover
- **THEN** the active tab's zoom SHALL change exactly as the corresponding keyboard shortcut does
- **AND** the chip SHALL update, and SHALL hide after 重置

#### Scenario: Follow the active tab

- **WHEN** the user switches to another tab whose zoom differs from the previous tab's zoom
- **THEN** the zoom chip SHALL show the newly active tab's percentage

### Requirement: Address field context menu

The address field SHALL provide a native right-click menu containing 撤销, 重做, 剪切, 复制, 粘贴, 粘贴并前往, and 全选. Right-clicking while the field is not focused SHALL first focus the field and select the full committed URL, so 复制 yields the complete URL including its scheme. 粘贴并前往 SHALL submit the clipboard text through the same input-resolution path as Enter, including search phrases, internal routes, and blocked-scheme errors.

#### Scenario: Right-click while blurred

- **WHEN** the user right-clicks the address field while it is not focused
- **THEN** the field SHALL receive focus and select the full committed URL
- **AND** the context menu SHALL open at the pointer

#### Scenario: Paste and go with a URL

- **WHEN** the clipboard contains an `https` URL and the user chooses 粘贴并前往
- **THEN** the application SHALL navigate the active tab to that URL
- **AND** the address draft SHALL be replaced by the submitted value

#### Scenario: Paste and go with a search phrase

- **WHEN** the clipboard contains text with whitespace and the user chooses 粘贴并前往
- **THEN** the application SHALL navigate to the configured search engine's results for that text

#### Scenario: Paste and go with a blocked scheme

- **WHEN** the clipboard contains a `javascript:`, `data:`, or `file:` value and the user chooses 粘贴并前往
- **THEN** the application SHALL NOT load it
- **AND** it SHALL show the same unsupported-address error as submitting the value with Enter

#### Scenario: Empty clipboard

- **WHEN** the clipboard is empty or contains only whitespace
- **THEN** 粘贴并前往 SHALL be disabled or SHALL do nothing

#### Scenario: Editing stays available

- **WHEN** the context menu is open on a focused field with an edited draft
- **THEN** 剪切, 复制, 粘贴, 全选, 撤销, and 重做 SHALL operate on the draft exactly as standard text editing does

### Requirement: Address field chips fit the capsule

The site chip, zoom chip, and permission badge SHALL remain fully inside the address capsule's curved ends and SHALL NOT overlap each other. Focus, hover, and warning colors of the chips SHALL follow the capsule outline, and the address text SHALL keep clear of every chip.

#### Scenario: Site chip at the leading end

- **WHEN** a page tab shows the site chip
- **THEN** the chip SHALL sit fully inside the curved leading end without crossing the arc
- **AND** the address text SHALL keep clear of the chip

#### Scenario: Zoom chip and badge at the trailing end

- **WHEN** the zoom chip is visible alongside the permission badge
- **THEN** both SHALL sit inside the curved trailing end without crossing the arc or overlapping each other
- **AND** the address text SHALL keep clear of both

#### Scenario: Chip states follow the capsule

- **WHEN** the site chip or zoom chip is hovered, focused, or showing the insecure warning state
- **THEN** its background and focus ring SHALL follow the capsule outline
- **AND** no square corner edges SHALL appear

### Requirement: Internal route suggestions

The omnibox SHALL offer the canonical internal routes as suggestions for queries that name them or start with `trove`. Accepting an internal route suggestion SHALL navigate the active tab to that route unless the user requested a new tab.

#### Scenario: Query prefix

- **WHEN** the user types `trove`, `trove://`, or a localized route name such as `媒体库`
- **THEN** the overlay SHALL list matching internal routes
- **AND** each row SHALL show the route's canonical URL

#### Scenario: Accept with a new tab

- **WHEN** the user accepts an internal route suggestion with `Alt+Enter`
- **THEN** the route SHALL open in a new internal tab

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
