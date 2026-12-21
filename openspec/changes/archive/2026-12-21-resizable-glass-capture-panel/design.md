# Design

## Context

See proposal.md for motivation. Current constraints that shape the approach:

- The Capture panel is a separate trusted `WebContentsView` (`captureView`) attached as an overlay next to the active content view. Its rectangle comes from `computeCapturePanel`, which hard-codes `CAPTURE_WIDTH = 320` and starts at `TOOLBAR_HEIGHT` (96px). See `packages/desktop/src/window/layout.ts`.
- The opaque `backdropView` currently spans the full content area including the panel column, and the native glass layer is inserted below every web view, so no material can show through the panel today. See `packages/desktop/src/window/glass-regions.ts` and `window_order.mm`.
- Glass state is already broadcast to the Capture renderer through `broadcastToUi`, but only the Shell renderer subscribes and toggles `window-glass` / `glass-liquid` body classes.
- The panel page paints an opaque `var(--panel)` background and has no resizable affordance; the toolbar row above it must remain untouched.
- `desktop-browser-shell` fixes the panel at 320px, and `desktop-liquid-glass` enumerates the glass regions; both need deltas, with existing scenario names preserved.

## Goals / Non-Goals

**Goals:**

- Resizable panel width with a persisted preferred width, a 280px floor, a 480px page-content floor while room remains, and a 720px ceiling.
- The panel column becomes a first-class glass region using the same clear Liquid Glass backend and theme-aware tints as the toolbar.
- Sticky panel header (title + Start/Stop) that stays above scrolling content.
- Deterministic fallback to today's opaque panel on unsupported glass, Reduce Transparency, and fullscreen.

**Non-Goals:**

- Vertical resizing, drag-to-close, or moving the panel to the left side.
- Changing the Chat dock width or its behavior.
- Native addon changes; the existing per-region API is sufficient.
- Forcing a black panel in light theme; tints follow the resolved theme.
- Reworking panel content layout beyond the header/scroll split.

## Decisions

### Width state: preferred vs effective

Persist a single `capturePanelWidth` preference (default 320). Layout computes the effective width as:

```
maxAllowed = min(720, windowWidth - chatWidth - 480)
effective  = clamp(preferred, 280, max(280, maxAllowed))
```

- Window shrink reduces the effective width only; the preference is untouched, so widening restores it. This mirrors `resolveChatWidth`, which already clamps without mutating state.
- When even 280px would push the page below 480px, the panel keeps 280 and the page takes the remainder — the same "clamp at zero" posture the layout already has for tiny windows.
- Alternative rejected: storing the effective width after every window resize destroys the user's preference and produces drift.

### Drag ownership: renderer divider with pointer capture

The divider is a 6px full-height strip inside the Capture renderer at its leading edge (`cursor: col-resize`, `role="separator"`). `pointerdown` captures the pointer, `pointermove` converts horizontal delta into a requested width, throttled with `requestAnimationFrame`, and each change is sent to the host. `pointerup` sends the final width with a commit flag; double-click resets to 320; Escape during the drag restores the starting width.

- macOS AppKit routes drag and mouse-up events to the view that received `mouseDown`, so a fast drag that outruns the view resize still delivers events. The panel edge tracks the pointer, so the pointer stays over the divider in steady state.
- The host is authoritative: it clamps, calls `layout()`, and syncs content/backdrop/panel/glass rects. The renderer never sets its own size.
- Alternatives rejected: a native spinner/poller in the main process (needs mouse-button polling or a new addon entry), and a separate resizer `WebContentsView` (an extra process and the same event-routing problem).

### Host state and IPC

- `AppPreferences` gains `capturePanelWidth: number` (normalized to a finite number in `[280, 720]`, default 320). It is loaded at boot next to `captureOpen` and persisted only on commit.
- New channel `desktop:capture-panel-width` carrying `{ width: number, commit: boolean }`. During a drag it only mutates the in-memory preferred width and relayouts; `commit: true` also writes preferences.
- `PanelState` does not need the width: the Capture renderer measures `window.innerWidth` for its drag origin, and no other renderer positions against the panel.
- No new broadcast event is needed; the capture view already receives panel and glass events through `broadcastToUi`.

### Layout and backdrop

- `LayoutOptions` gains `captureWidth`; `computeCapturePanel` uses the clamped effective width.
- `ViewLayout` gains `captureRect` (same rectangle as the panel view) so glass geometry consumes the same layout model instead of recomputing.
- `backdrop.width` ends at `contentRight` (window minus chat minus capture), and the backdrop is fully transparent while glass is active, so the single window pane shows through every column. When the panel paints opaque, the view itself covers the strip.
- `computeGlassRegions` returns one full-window pane for the main window instead of per-column regions. Earlier iterations split material per chrome band, chat column, and capture column; every boundary between two `NSGlassEffectView`s drew a specular edge (a line across the panel top and, when the split moved, a vertical line in the title band). One pane has no internal edges at all.
- `captureView` is created with a transparent background color. The page keeps an opaque background unless the glass body class is present, so opaque backends look exactly as today.
- The Capture renderer subscribes to `getGlass` / `onGlass` and toggles `window-glass` and `glass-liquid` on `document.body`, mirroring the Shell.
- CSS: in glass mode the page background becomes transparent and `#capture` stacks the chrome field tint with the active-tab black band (`--glass-chrome-tint` + `--chrome-band-surface`), so the panel is shaded exactly like the highlighted tab and the toolbar. Light and dark themes follow their tokens.
- Header: the title and Start/Stop move into a sticky header strip using the same material/tint; the rest of the panel scrolls beneath it.
- Alternative rejected: CSS-only translucency over the opaque backdrop — a `WebContentsView` cannot blur pixels outside its own document, so it would read as flat dark grey rather than glass.

### Pane seam risk

Per-region glass panes draw a specular edge on every boundary. Two earlier geometries each traded one seam for another: a pane split at the toolbar bottom drew a line across the panel top; moving the split to the title band drew a vertical line in the title bar.

- Chosen fix: render the whole window over a single glass pane. With no internal pane boundaries, the panel top, title band, and docked chat joints cannot draw material edges.
- The only remaining line is the Capture panel's 1px `--glass-edge` border, which is deliberate chrome rather than material.
- Validate live with a full-window screenshot; unit tests cover the single-region geometry.

## Risks / Trade-offs

- [One full-window pane costs a larger glass surface] → the pane sits under opaque page content, so only chrome, panel, and chat bands sample it.
- [Drag events lost when the view lags the pointer] → 6px divider plus per-frame updates; acceptable on macOS. If it ever stalls, a native poller is the fallback.
- [Persisted width from an ultra-wide window looks odd on a small display] → effective clamp handles it without mutating the preference.
- [Transparent view shows the opaque window background during page load] → the window/backdrop colors are the same theme color, so the flash is invisible; keep the opaque page rule outside glass mode.
- [Light theme no longer black] → intentional; the panel follows the toolbar's theme-aware tint, and text/controls keep theme tokens.
- [Preference writes on every drag frame] → avoided by committing on pointer-up only.

## Migration Plan

- Existing installs read no `capturePanelWidth`, normalize to the 320 default, and keep their current look; the preference is written on the first drag commit or double-click reset.
- Rollback: remove the preference field and channel; the layout falls back to the constant. No data migration is involved.
- Verification: `pnpm test` for layout/glass/contract suites, then a live dark/light pass with glass on, Reduce Transparency on, and fullscreen, confirming panel width drag, clamping, persistence across restart, and header stickiness.
