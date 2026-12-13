# Tasks

## 1. Home address field capsule

- [x] 1.1 In `packages/ui/src/styles/shell.css`, change `#address` border radius from `6px` to `999px`; verify the effective radius clamps to half the 32px height (16px) and both ends render as semicircles in the running app (`pnpm dev:desktop:ui`), light and dark themes.
- [x] 1.2 Change `.permission-badge` right inset from `4px` to `10px`; verify with a pending permission request that `#permission-badge` sits fully inside the curved trailing end at normal and narrow window widths and the address text still clears the badge.
- [x] 1.3 Verify the focus outline, disabled controls, and `body.window-glass` states apply to the capsule outline with no square corners.

## 2. Start page search field

- [x] 2.1 In `packages/ui/src/sections/start/start.css`, give `.start-search .ant-input-affix-wrapper` and its submit button `border-radius: 999px`; verify on the start page that the input and 打开 button render as a capsule group with no square inner corners at Ant Design's large size.

## 3. Verification

- [x] 3.1 Run `pnpm lint` and `pnpm test` at the repo root and confirm both pass.
- [x] 3.2 Manual visual pass in `pnpm dev`: window-only screenshots (delete afterwards) of the address field at normal and narrow widths, start page, light and dark, glass on/off; confirm the omnibox suggestion overlay and permission bubble still anchor to the field rectangle.

## Workflow follow-up

- Archive the change after review and verify the archived `desktop-omnibox` spec includes the capsule requirement.
