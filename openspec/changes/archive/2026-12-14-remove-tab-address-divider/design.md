# Design

## Context

See `proposal.md` — Why. Constraints that shape the approach:

- A CSS hairline also sat on the glass title band: `body.window-glass #titleband { box-shadow: inset 0 -1px 0 var(--glass-edge) }` in `packages/ui/src/styles/shell.css`. In opaque mode the title band has no bottom border (the old `#titleband::after` rule is already gone in the working tree).
- The native chrome is two adjacent `NSGlassEffectView` panes (`titlebar` 0–44, `toolbar` 44–96). Each Liquid Glass pane draws a specular edge on its bounds, so the 44px boundary renders a bright seam even after the CSS hairline is gone. Pixel probing confirms a soft ~1px highlight line at exactly 44px, uniform across the window.
- The address row draws its own bottom border: `#toolbar { border-bottom: 1px solid var(--line) }`, overridden to `--glass-edge` when glass is active. That is the white line over the page. The palette contract (`--glass-edge` → `GlassEdge`) stays, but no chrome rule draws with it afterwards.
- `body.window-glass #toolbar` keeps no other decoration; `prefers-reduced-transparency: reduce` currently resets the title-band shadow to `none` and the toolbar border color, both of which go away.
- The pending `desktop-internal-pages` delta replaces the Home-only "Chrome-style page tabs" requirement with "Chrome-style tabs" and keeps the "SHALL NOT render a separator line between the tab strip and the toolbar row" scenario; its removed "Title band separator clears the navigation rail" requirement confirms the separator is no longer part of the design.

## Goals / Non-Goals

**Goals:**

- No line of any kind between the tab strip and the address row in every theme, glass state, and transparency setting.
- Keep the tab strip / toolbar tint distinction and the active tab's attachment unchanged.

**Non-Goals:**

- Re-tinting the glass chrome or changing the palette contract for `--glass-edge`.
- Changing the omnibox/permission overlay geometry or the content top offset.

## Decisions

**1. Delete the hairline instead of softening or tinting it.**

- The spec forbids a separator line outright; a dimmer or color-matched line would still be a line and still visible over bright wallpapers.
- Surface tint already differentiates the tab-strip frame from the toolbar; the active tab's highlight carries the "attached" read.

**2. Remove the `box-shadow` declaration from the glass title-band rule and the dead reset in the reduced-transparency block.**

- Leaving `box-shadow: none` in the reduced-transparency block after deleting the base declaration would be misleading dead code.
- The glass background tint (`--glass-chrome-tint`) on `#titleband` stays, so the chrome still reads as glass.

**3. Remove the address row's bottom border instead of recoloring it.**

- The user asked for the white line over the page to go; any border color is still a line.
- `#toolbar` keeps its 52px box height, so dropping the 1px border only adds a pixel of interior space — no layout change.
- `--glass-edge` remains in the palette map and both theme blocks because the token-consistency test requires it; it just stops being referenced by the chrome.

**4. Merge the title band and address row into one native glass pane.**

- `computeGlassRegions` emits a single `chrome` pane spanning `TOOLBAR_HEIGHT` (96px) whenever the two rows share a width (chat off or floating). With the chat docked the address row ends at the chat column, so the chrome tiles as an L: one `chrome` pane for the left column (0–96px tall) and a `titlebar` strip above the chat column (0–44px), leaving the only vertical edge at the chat column boundary where a seam is expected.
- Alternative: overlap or inset the panes by a pixel — the specular edge simply moves to the new boundary; rejected.
- Alternative: remove the native glass from one row — loses the material under the tab strip; rejected.
- The pane ids stay per-slot so the controller's add/update/remove sync is unchanged; the `toolbar` id disappears whenever the pane is merged, and the controller removes it.

**5. Tuck the merged pane two pixels under the content top.**

- The merged pane's own bottom specular edge landed exactly at the chrome/content boundary and reproduced the same white line after the CSS border was removed.
- The content view paints above the native panes, so extending the pane two pixels past `TOOLBAR_HEIGHT` hides that edge behind the page. The tuck is invisible except during a page's transparent first paint, where two extra pixels of glass match the surrounding chrome.

## Risks / Trade-offs

- [Flat look in glass mode] → The tab strip, address row, and page read as one surface; verify with a high-contrast wallpaper that the active tab still reads as attached via its highlight and the tinted toolbar.
- [Remaining native seam] → If a seam still shows, it comes from the pane edge or the compositor, not CSS; report it rather than adding a compensating line.
- [Docked-chat vertical seam] → The L-shape leaves one vertical edge at the chat column boundary; that reads as the chat column's own edge and is not the reported line.
- [Tuck shows through transparent pages] → During a page's first paint the extra two pixels of glass appear as part of the chrome; acceptable and briefer than the previous border.
- [Main-process restart] → Region tiling changes only take effect after the app restarts; the native addon does not need a rebuild.
- [Stale main-spec scenarios] → The main `desktop-window-chrome` text still mentions a non-Home bottom separator until `desktop-internal-pages` is archived; this change follows the successor requirement and adds no counter-spec.

## Migration Plan

CSS change plus a main-process region-tiling change; rollback is reverting the stylesheet edits and `computeGlassRegions`.
