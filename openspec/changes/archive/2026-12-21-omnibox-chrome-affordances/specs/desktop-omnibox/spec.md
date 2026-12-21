# Spec Delta

## ADDED Requirements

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
