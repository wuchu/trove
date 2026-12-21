# desktop-keychain-autofill Specification


## Purpose

Lets the desktop browser fill login forms from credentials the user already keeps in the macOS Keychain, without storing, syncing, or managing passwords itself.

## Requirements

### Requirement: Opt-in keychain autofill

The macOS Keychain autofill source SHALL be disabled by default and SHALL perform no keychain reads or expose fill actions until the user enables it in settings.

#### Scenario: Disabled by default

- **WHEN** the application starts with default preferences
- **THEN** the password context menu SHALL NOT include Keychain fill actions
- **AND** no Keychain lookup SHALL run for page tabs

#### Scenario: Enabling the source

- **WHEN** the user enables 从 macOS 钥匙串填充登录 in the 通用 settings tab
- **THEN** subsequent password-field menus on user page tabs MAY offer Keychain fill actions

### Requirement: Read-only system credential source

The application SHALL read credentials only from macOS Keychain internet-password items and SHALL NOT create, update, delete, or copy credential items. It MUST NOT read Chrome profiles, cookies, or Chrome-saved passwords.

#### Scenario: Read an internet password

- **WHEN** the user chooses an account for the current host
- **THEN** the application SHALL look up that account's internet-password item in the system Keychain
- **AND** SHALL NOT modify any Keychain item

#### Scenario: No profile import

- **WHEN** Keychain autofill is active
- **THEN** the application SHALL NOT read or decrypt Chrome profile data, cookies, or Chrome password databases

### Requirement: Exact-host matching

The application SHALL match a page to credential items only by the page's exact HTTPS hostname, optionally ignoring a single leading `www.`. It MUST NOT match parent domains, other subdomains, wildcards, or HTTP pages.

#### Scenario: Exact host

- **WHEN** the active page is `https://login.example.com/signin`
- **THEN** only Keychain items whose server is `login.example.com` SHALL be offered

#### Scenario: `www` normalization

- **WHEN** the active page host is `www.example.com` and an item's server is `example.com`
- **THEN** that item MAY be offered as a match

#### Scenario: Insecure pages

- **WHEN** the active page uses `http:` or a non-web scheme
- **THEN** no Keychain fill action SHALL be offered

### Requirement: Password-field context menu

On an enabled user page tab, right-clicking a password input SHALL offer a localized fill entry that lists the known accounts for the page host and SHALL NOT reveal any password in the menu.

#### Scenario: Accounts listed

- **WHEN** the user right-clicks a password input on an HTTPS page with known accounts
- **THEN** the context menu SHALL show 填充登录 with one entry per known username
- **AND** no password value SHALL appear in the menu or its labels

#### Scenario: No known account

- **WHEN** no username can be determined from the form or the local index
- **THEN** the fill entry SHALL be shown disabled with a localized "no saved login" label

#### Scenario: Agent and internal tabs

- **WHEN** the context menu opens on an AI-owned page tab or a `trove://` internal tab
- **THEN** no Keychain fill action SHALL be offered

### Requirement: Form fill semantics

Choosing an account SHALL fill the username and password inputs of the login form containing the targeted password field, dispatch input and change events, leave the rest of the page unchanged, and MUST NOT submit the form automatically.

#### Scenario: Fill login form

- **WHEN** the user chooses an account
- **THEN** the form's username and password values SHALL be set
- **AND** `input` and `change` events SHALL be dispatched for each filled field
- **AND** no form submission or navigation SHALL be triggered by the fill

#### Scenario: Unrelated fields

- **WHEN** the login form contains other inputs
- **THEN** only the username and password fields SHALL be filled

### Requirement: Keychain authorization handling

Keychain reads SHALL run asynchronously and SHALL NOT block the application while macOS displays an authorization prompt. Cancellation, denial, or an unavailable item SHALL leave the page unchanged and surface a localized error.

#### Scenario: User cancels the prompt

- **WHEN** macOS asks for Keychain access and the user cancels
- **THEN** the page fields SHALL remain unchanged
- **AND** a localized error SHALL be shown
- **AND** the application SHALL remain responsive

#### Scenario: Keychain unavailable

- **WHEN** `/usr/bin/security` is unavailable or the platform is not macOS
- **THEN** the feature SHALL report itself unavailable and SHALL NOT offer fill actions

### Requirement: No secret persistence

The application MUST NOT persist passwords in preferences, indexes, logs, diagnostics, or AI context, and SHALL release the password value after the fill attempt.

#### Scenario: Index contents

- **WHEN** the local account index is written
- **THEN** it SHALL contain only host names and usernames
- **AND** it SHALL NOT contain any password

#### Scenario: Logging

- **WHEN** a Keychain read or fill fails
- **THEN** error text SHALL be redacted and SHALL NOT include the password

### Requirement: Local account index

The application MAY keep a per-host username list in its user-data directory to populate the fill menu, and SHALL record only usernames observed from a login form or successfully filled.

#### Scenario: Index growth

- **WHEN** a username is observed for a host
- **THEN** it MAY be recorded for that host
- **AND** duplicate usernames SHALL NOT be repeated

### Requirement: Login-form affordance

While enabled, the application SHALL detect a visible password field in a web page and show a lock affordance anchored to that field. Showing the affordance SHALL NOT read the Keychain or trigger an authorization prompt.

#### Scenario: Affordance appears

- **WHEN** an enabled user page tab renders a visible password field
- **THEN** a lock affordance SHALL appear next to that field
- **AND** no Keychain read or authorization prompt SHALL occur until the user activates it

#### Scenario: Affordance is hidden when unavailable

- **WHEN** the preference is off, the tab is AI-owned, the tab is internal, or the frame is not HTTPS
- **THEN** no affordance SHALL be shown

#### Scenario: Affordance follows the field

- **WHEN** the user scrolls, resizes the window, or the page re-renders within the same document
- **THEN** the affordance SHALL track the password field's position
- **AND** it SHALL disappear when the field leaves the viewport

### Requirement: Activation reads the Keychain

Activating the affordance SHALL present the known accounts for the frame's host in a trusted in-page surface. Choosing an account SHALL read the Keychain, fill the form, and MUST NOT submit it. Cancellation or denial SHALL leave the page unchanged and surface a localized error in that surface.

#### Scenario: Choose an account

- **WHEN** the user activates the affordance and chooses an account
- **THEN** the application SHALL read that account's Keychain item
- **AND** fill the form's username and password inputs
- **AND** dispatch `input` and `change` events
- **AND** SHALL NOT submit the form

#### Scenario: No known account

- **WHEN** no username can be derived from the form or the local index
- **THEN** the surface SHALL show a localized "no saved login" state
- **AND** SHALL NOT read the Keychain

#### Scenario: Authorization denied

- **WHEN** macOS authorization is cancelled or denied
- **THEN** the form SHALL remain unchanged
- **AND** the surface SHALL show a localized error

### Requirement: Narrow credential bridge

The page-view preload SHALL expose only the credential affordance and SHALL NOT expose any page-world API. It SHALL ignore synthetic activation events, and the main process SHALL bind every credential read to the requesting frame's HTTPS origin and to user-owned page tabs.

#### Scenario: Synthetic activation is ignored

- **WHEN** page script dispatches a click or key event on the affordance
- **THEN** the application SHALL NOT list accounts, read the Keychain, or fill the form

#### Scenario: Origin binding

- **WHEN** a frame requests an account list or a fill
- **THEN** the main process SHALL derive the host from that frame's own URL
- **AND** reject the request when the frame is not HTTPS or the tab is not a user page tab

#### Scenario: No page-world credential API

- **WHEN** page script inspects the window object
- **THEN** it SHALL NOT find an application API that returns or lists credentials
