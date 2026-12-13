# Design

## Context

See `proposal.md` — Why. The current state that shapes the approach:

- The Home address field is `#address` in `packages/ui/src/styles/shell.css`: 32px tall, `border-radius: 6px`, inside `.address-field` which is a flexible flex row.
- The permission badge is absolutely positioned in the field with `right: 4px`, 24px tall, 5px radius. The field keeps `padding-right: 58px` while a badge is present.
- The omnibox suggestion overlay and the permission bubble are separate trusted views whose rectangles are measured from the address field's element bounds. Radius does not affect those measurements.
- The start page is a trusted internal page (`packages/ui/src/sections/start/StartPage.tsx`) using an Ant Design `Input` (`size="large"`, search prefix) plus a primary `Button` submit control.

## Goals / Non-Goals

**Goals:**

- Semicircular capsule ends on the Home address field and the start page search input.
- The permission badge visually contained inside the capsule's curved trailing end, with no behavior change.
- Zero layout, measurement, IPC, or behavior changes.

**Non-Goals:**

- Changing the omnibox suggestion overlay radius (stays 8px, matching Chrome's contrast between capsule field and softer menu).
- Changing the global Ant Design radius token or any console/library inputs.
- Changing the address field height, toolbar height, or hit areas.

## Decisions

**1. Use `border-radius: 999px` (stadium), not `50%` and not `16px`.**

- `999px` clamps to half the smaller dimension, producing perfect semicircle ends at any field height. It survives future height changes.
- `16px` is today's exact half-height but becomes wrong if the field height changes.
- Literal `50%` on a wide element renders as an ellipse (lens shape) and clips the ends of the text — explicitly rejected.
- Alternative: a CSS variable `--address-radius: calc(height / 2)` — unnecessary indirection; the CSS clamp already does this.

**2. Increase the permission badge's right inset from 4px to 10px.**

- Geometry: with a 32px-tall capsule the arc inset at the badge's top corner (4px from the top) is ≈5.4px from the trailing edge. A 4px inset would cross the arc; 10px keeps the entire 24px badge chip inside the curve and leaves room for the 1px border.
- Keep the badge's 24px height and chip styling; only the inset changes. `padding-right: 58px` on `.has-permission #address` still clears the badge.
- Alternative: make the badge circular — a visual redesign beyond the requested shape change; rejected.

**3. Override the start page input and submit button in `start.css`, not via the Ant Design theme.**

- `.start-search .ant-input-affix-wrapper` and the adjacent `.ant-btn` get `border-radius: 999px` so the input and the 打开 button read as one pill group.
- Changing AntD's `borderRadius` token would leak into every console page and is out of scope.

**4. Leave the suggestion overlay at 8px radius.**

- Chrome pairs a fully rounded field with a modestly rounded menu; matching the field's radius would make the dropdown look like a second input. No change to `omnibox/styles.css`.

## Risks / Trade-offs

- [Badge overlap at narrow widths] → The field can shrink below the text + badge width; verify the badge stays inside the arc and the text truncates at narrow window widths.
- [Ant Design internal corners] → `ant-input-affix-wrapper` contains an inner `<input>`; the wrapper radius alone is sufficient (no suffix element), but verify no square inner corners appear in large size.
- [Glass and focus states] → Colors are inherited from existing tokens; verify the focus ring and glass tint still read correctly on the semicircular ends in light and dark themes.
- [Visual regression elsewhere] → The change is limited to three selectors plus the start page group; run the shell/start screens at normal and narrow widths.

## Migration Plan

Pure CSS change; no data or config migration. Rollback is reverting the stylesheet edits.
