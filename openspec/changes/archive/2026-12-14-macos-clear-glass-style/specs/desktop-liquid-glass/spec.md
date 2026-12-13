# Spec Delta

## ADDED Requirements

### Requirement: Clear Liquid Glass style

On macOS 26 or later, when glass is enabled, every native glass region SHALL use the clear Liquid Glass style rather than the default regular style. The chrome tints SHALL be tuned so the desktop backdrop remains perceptible through the title band, toolbar, and chat canvas, while chrome text and controls keep the legibility guaranteed by the readability requirement.

#### Scenario: Clear style on launch

- **WHEN** the desktop app launches on macOS 26 or later with glass enabled
- **THEN** the title band, toolbar, docked chat canvas, and floating chat window SHALL render over the clear glass style
- **AND** desktop backdrop color and coarse detail SHALL remain perceptible through those regions
- **AND** the reported glass state SHALL identify the clear style

#### Scenario: Chrome legibility over a busy wallpaper

- **WHEN** a high-contrast wallpaper sits behind the window while the clear style is active
- **THEN** tab titles, address text, and toolbar controls SHALL remain legible in both themes
- **AND** the chrome tint SHALL provide the contrast backing the clear material does not

#### Scenario: Theme changes keep the clear style

- **WHEN** the user forces light or dark, or the system appearance changes while the theme mode is `system`
- **THEN** the material SHALL remain clear and the chrome tint SHALL follow the resolved theme
- **AND** chat content surfaces SHALL keep their high-opacity background

#### Scenario: Clear style unavailable

- **WHEN** the app runs on macOS without `NSGlassEffectView`
- **THEN** the classic visual-effect material SHALL render unchanged
- **AND** the reported glass state SHALL NOT claim the clear style

#### Scenario: Reduce Transparency or fullscreen

- **WHEN** Reduce Transparency is enabled or the window enters fullscreen
- **THEN** glass SHALL be treated as unavailable and surfaces SHALL render opaque
- **AND** no clear-style region SHALL remain on screen
