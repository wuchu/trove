# Spec Delta

## MODIFIED Requirements

### Requirement: Readable content over glass

Glass SHALL be limited to the chrome and canvas layer. Chat content surfaces SHALL retain a high-opacity content material so messages, approvals, the tool timeline, and the composer remain legible over any desktop backdrop.

#### Scenario: Busy wallpaper

- **WHEN** a high-contrast or detailed wallpaper is behind the window
- **THEN** chat messages, approval cards, tool timeline rows, and the composer SHALL keep a high-opacity background
- **AND** their text SHALL remain legible
- **AND** the glass canvas SHALL NOT reduce text contrast below the readable threshold of the active theme

#### Scenario: Surface distinction survives glass

- **WHEN** glass is enabled
- **THEN** the title band SHALL keep the clear-glass chrome tint
- **AND** the active tab and the address row SHALL paint the same semi-transparent black fill over that chrome surface
- **AND** inactive tabs SHALL paint semi-transparent grey fills
- **AND** the active tab SHALL read as clearly stronger than the inactive tabs
- **AND** chrome text and controls SHALL remain at or above the readable contrast of the active theme
