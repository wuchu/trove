# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop navigation uses Ant Design icons

The desktop UI SHALL render navigation affordances with `@ant-design/icons` components instead of emoji or Unicode glyph substitutes.

#### Scenario: Navigation rail icons

- **WHEN** internal tabs render in the tab strip
- **THEN** each route SHALL use a fixed Ant Design icon: `HomeOutlined` (`trove://start/`), `PictureOutlined` (`trove://library/`), `TagsOutlined` (`trove://tags/`), `ThunderboltOutlined` (`trove://automations/`), and `SettingOutlined` (`trove://settings/`)

#### Scenario: Home tab strip icons

- **WHEN** the tab strip renders
- **THEN** the new-tab button SHALL use `PlusOutlined`
- **AND** each closable tab SHALL use `CloseOutlined`
- **AND** an agent-owned tab SHALL show a `RobotOutlined` marker

#### Scenario: Start page shortcut icons

- **WHEN** the start page renders its shortcut controls
- **THEN** each shortcut SHALL use the same route icon shown in the tab strip
