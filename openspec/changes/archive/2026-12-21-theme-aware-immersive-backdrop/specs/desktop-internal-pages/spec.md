# Spec Delta

## MODIFIED Requirements

### Requirement: Internal scheme and route namespace

The application SHALL register `trove:` as a privileged, standard, secure scheme served only by the application. The canonical routes SHALL be `trove://start/`, `trove://library/`, `trove://tags/`, `trove://automations/`, and `trove://settings/`. A route written without its trailing slash SHALL resolve to the canonical form. An unknown host or path SHALL render an in-app not-found state, themed to the active application theme, without any network request.

#### Scenario: Open a canonical route

- **WHEN** the user navigates to `trove://library/`
- **THEN** an internal page tab showing the media library SHALL open
- **AND** the address field SHALL show `trove://library/`

#### Scenario: Alias without trailing slash

- **WHEN** the user enters `trove://library` and confirms
- **THEN** the application SHALL treat it as `trove://library/`
- **AND** the address field SHALL show the canonical form

#### Scenario: Unknown route

- **WHEN** the user enters `trove://does-not-exist/`
- **THEN** the application SHALL show an in-app not-found state with a link back to `trove://start/`
- **AND** it SHALL NOT issue a network request or a web search

#### Scenario: Not-found page follows the theme

- **WHEN** the user opens an unknown `trove://` route while the light theme is active
- **THEN** the not-found page SHALL render a light background with dark text
- **AND** in the dark theme it SHALL render a dark background with light text

### Requirement: Internal page reload and failure

Reloading an internal tab SHALL reload its current route in place without losing it. A failed internal page load SHALL show a retry state that reloads the same route, painted with the active application theme.

#### Scenario: Reload keeps the route

- **WHEN** the user reloads an internal tab
- **THEN** the page SHALL reload the same canonical route
- **AND** the address field SHALL keep showing that route

#### Scenario: Load failure offers retry

- **WHEN** an internal page fails to load
- **THEN** the tab SHALL show a retry state
- **AND** activating retry SHALL reload the same route

#### Scenario: Failure page follows the theme

- **WHEN** a load-failure retry state is shown while the theme changes
- **THEN** the failure page background and text SHALL match the newly resolved theme
