# Spec Delta

## MODIFIED Requirements

### Requirement: React Copilot island

The trusted desktop UI SHALL mount the Copilot chat as a React application in a dedicated chat renderer document, hosted either in a chat sidecar window or a docked `WebContentsView`. The chat SHALL NOT be mounted as a column inside the chrome renderer. Both the chat surface and the surrounding trusted shell SHALL be React components provided by the `ui` package.

#### Scenario: Mount the chat

- **WHEN** the chat host loads
- **THEN** it SHALL mount the Copilot chat React application from the chat document
- **AND** the shell, title band, tab strip, toolbar, internal page tabs, capture panel, menus, and overlays SHALL continue to render from the chrome React application
- **AND** the chat SHALL remain available when the user switches between any tabs

#### Scenario: Switch presentation

- **WHEN** the chat moves between the floating sidecar and the docked view
- **THEN** the chat React application SHALL preserve its draft, scroll anchor, expanded groups, and drawer state
- **AND** it SHALL NOT remount into an empty conversation

#### Scenario: Unmount or reload

- **WHEN** the chat host reloads or closes
- **THEN** the chat component SHALL clean up Copilot subscriptions before remounting
- **AND** it SHALL NOT leave duplicate send/control listeners
