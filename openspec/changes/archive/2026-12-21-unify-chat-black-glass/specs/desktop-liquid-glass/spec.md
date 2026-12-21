# Spec Delta

## ADDED Requirements

### Requirement: Chat panel glass tint

When glass is enabled, the docked chat column and the floating Copilot window SHALL render over the same theme-aware surface as the toolbar and the highlighted tab: the chrome field tint stacked with the black band, using the window's clear material rather than a fully clear or frosted canvas. Chat content surfaces (cards, bubbles, timeline rows, and the composer) SHALL keep their high-opacity material so messages and controls stay legible.

#### Scenario: Docked chat column

- **WHEN** the chat is docked and glass is enabled
- **THEN** the column SHALL paint the toolbar/tab surface over the window glass pane
- **AND** the surface SHALL follow the resolved theme, so dark theme reads as black glass and light theme as the light variant

#### Scenario: Floating Copilot window

- **WHEN** the chat floats as a sidecar window and glass is enabled
- **THEN** the whole window SHALL paint the toolbar/tab surface over the clear material
- **AND** it SHALL NOT request the regular frosted material
- **AND** the rounded window corners SHALL remain intact

#### Scenario: Theme change while running

- **WHEN** the user switches between light and dark while the chat is visible
- **THEN** the chat glass tint SHALL update with the rest of the glass surfaces without a reload
- **AND** chat text and cards SHALL keep the active theme's contrast

#### Scenario: Chat glass fallback

- **WHEN** glass is unavailable, Reduce Transparency is enabled, or the chat window is in native fullscreen
- **THEN** the chat surfaces SHALL render with the existing opaque theme surfaces
- **AND** they SHALL NOT expose the desktop backdrop
