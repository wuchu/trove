# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Internal route suggestions

The omnibox SHALL offer the canonical internal routes as suggestions for queries that name them or start with `trove`. Accepting an internal route suggestion SHALL navigate the active tab to that route unless the user requested a new tab.

#### Scenario: Query prefix

- **WHEN** the user types `trove`, `trove://`, or a localized route name such as `媒体库`
- **THEN** the overlay SHALL list matching internal routes
- **AND** each row SHALL show the route's canonical URL

#### Scenario: Accept with a new tab

- **WHEN** the user accepts an internal route suggestion with `Alt+Enter`
- **THEN** the route SHALL open in a new internal tab
