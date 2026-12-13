# Proposal

## Why

In glass mode a line runs between the tab strip and the address row. Removing the CSS title-band hairline was not enough: the title band and the address row are two adjacent native Liquid Glass panes, and each pane draws a specular edge, so their shared boundary still paints a bright seam whenever the window is active. The address row also draws its own bright border against the page — the white line over the webpage — which the user wants gone as well. Both contradict the Chrome-style design where the tab strip, address row, and page read as one surface, and the tab-strip line violates the existing `desktop-window-chrome` requirement that the title band SHALL NOT render a separator line between the tab strip and the toolbar row.

## What Changes

- Remove the bottom inset shadow from `body.window-glass #titleband` in `packages/ui/src/styles/shell.css`; the reduced-transparency override drops its now-unneeded `box-shadow: none`.
- Remove the address row's bottom border in every mode (`#toolbar`'s `border-bottom` and the glass `--glass-edge` overrides), so no white line sits between the address row and the page.
- Merge the title band and the address row into a single native glass pane wherever they share a width, so no horizontal glass edge crosses the tab strip / address row boundary, and tuck that pane two pixels under the content top so its own bottom specular edge is hidden behind the content view. With a docked chat column the chrome tiles as an L: one pane for the left chrome column and one title-band strip above the chat column, keeping the only vertical edge at the chat column boundary.
- The glass chrome separates the tab strip from the address row by surface tint alone — no line, border, or glass edge in light, dark, glass, or opaque-fallback states. `--glass-edge` stays defined in the palette contract but the chrome no longer draws with it.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none) — the "no separator line between tab strip and toolbar row" behavior is already required by `desktop-window-chrome` (the pending `desktop-internal-pages` delta carries it forward as "Chrome-style tabs"). This change is an implementation fix, so it sets `skip_specs: true`.

## Impact

- `packages/ui/src/styles/shell.css` (the glass title-band rule and its reduced-transparency block).
- `packages/desktop/src/window/glass-regions.ts` and its unit test: native glass panes tile as one chrome pane (L-shape only when the chat is docked). Main-process change; requires an app restart, no rebuild of the native addon.
- No IPC, layout-measurement, or theme-token changes; `--glass-edge` stays for the toolbar's bottom edge.

