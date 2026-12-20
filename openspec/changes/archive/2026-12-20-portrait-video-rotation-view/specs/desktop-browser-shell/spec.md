# Spec Delta

## MODIFIED Requirements

### Requirement: Toolbar tools menu

The toolbar SHALL group find, zoom, and the portrait-rotation quick toggle into a single tools menu instead of inline controls. The menu SHALL render in its own always-on-top overlay panel anchored under the 更多 control, so its items stay clickable above any page content.

#### Scenario: Open the tools menu

- **WHEN** the user opens the toolbar tools menu
- **THEN** it SHALL list 页内查找, 缩小, 放大, 重置缩放 with the current zoom percentage, and 视频自适应旋转 in that order
- **AND** each find or zoom item SHALL show its keyboard shortcut; 视频自适应旋转 shows a checked state instead
- **AND** the menu SHALL appear as an overlay above the page area with real mouse clicks landing on its items

#### Scenario: Open find from the tools menu

- **WHEN** the user chooses 页内查找
- **THEN** the find bar SHALL open with its input focused
- **AND** find SHALL work on page and internal tabs

#### Scenario: Change zoom from the tools menu

- **WHEN** the user chooses 缩小, 重置缩放, or 放大
- **THEN** the active tab's zoom SHALL change exactly as the corresponding keyboard shortcut does

#### Scenario: Close the tools menu

- **WHEN** the user chooses an item, presses Escape, clicks outside the menu, switches tabs, or the active page starts navigating
- **THEN** the menu overlay SHALL close and page interaction SHALL resume normally
