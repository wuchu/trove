# Design

## Context

See proposal.md for motivation. Current constraints:

- One `WebContentsView` carries the chat renderer across docked and floating presentations (reparenting in `packages/desktop/src/chat-host/chat-window.ts`), so any canvas-level styling change applies to both.
- Glass state already reaches the chat renderer; it toggles `chat-glass` on the body and `data-glass` on the chat root (`packages/ui/src/chat/CopilotApp.tsx`). Glass mode currently sets `--chat-canvas: transparent` (`packages/ui/src/chat/styles.css`).
- The floating window's controller was just switched to the `regular` style (`chat-window.ts`, from the now-deleted `copilot-blur-material` change). The style argument on `createGlassController` can stay.
- `--glass-panel-tint` (from the Capture panel change) duplicated the tab surface as a single token; the highlighted tab and toolbar are really the chrome field tint plus the black band (`--glass-chrome-tint` + `--chrome-band-surface`). `--glass-chat-tint` is defined in both palettes but referenced by no CSS.
- The chat content cards already use `color-mix(..., 88–90%, transparent)` under `data-glass`, which stays legible over a dark/light tint.

## Goals / Non-Goals

**Goals:**

- Both chat surfaces read as the highlighted tab: clear material plus the chrome field tint and black band, theme-aware.
- Floating window returns to clear material; no native addon work.
- Remove the dead chat tint token and the panel-only token so the palette contract has one chrome surface.

**Non-Goals:**

- Changing chat layout, header composition, card opacity, composer geometry, or behavior.
- Distinguishing docked vs floating styling (the shared renderer keeps one look).
- Touching chrome, Capture panel geometry, or chat window geometry/radius.
- Persisting any new user preference.

## Decisions

### Stack the tab composite on the chat root

Set the glass-mode chat root to `background-color: var(--glass-chrome-tint)` with `background-image: linear-gradient(var(--chrome-band-surface), var(--chrome-band-surface))` — exactly the `#toolbar` recipe — keeping the body transparent so the native material still composes underneath. The `--chat-canvas` variable stays transparent so nested inset surfaces (code blocks, hover fills) do not stack another layer. This matches the Capture panel, which uses the same composite, and the highlighted tab, which draws the same black band over the same field.

- Alternative rejected: keeping a single `--glass-panel-tint` token. One rgba cannot express the field-plus-band composite, and it drifts from the tab color.
- Alternative rejected: increasing the native region's tint alpha. The native tint is deliberately light (0.1) for every region; changing it per window would fork the glass controller and still not cover the renderer canvas.

### Drop the regular style override

`ChatWindowHost` stops passing `'regular'`, so the floating window uses the window's resolved style (clear), matching the main window. The `style` argument on `createGlassController` remains for future per-window needs; removing it would touch the glass API for no benefit.

### Surface fallback stays as-is

`body.chat-page.chat-glass` only applies while glass is active. With glass off, the body uses `--surface-app` and `data-glass` is false, so the existing opaque chat look already satisfies the fallback scenarios; no new CSS branch is needed.

### Remove the dead tokens

`--glass-chat-tint` has no consumers, and `--glass-panel-tint` is superseded by the chrome composite. Delete both from `CSS_VAR_MAP`, both palettes, all three `global.css` blocks, and the pinning test, rather than leaving misleading extra chat colors. The contract test iterates `CSS_VAR_MAP`, so it stays honest.

## Risks / Trade-offs

- [Docked chat no longer shows the desktop through it] → intended; it now matches the highlighted tab. Cards and composer keep high-opacity surfaces, and the lighter band keeps the desktop perceptible.
- [The tab band over a busy wallpaper may reduce contrast] → the chrome tint provides the backing, exactly as it does for the toolbar; text uses theme tokens.
- [Light theme gets a light glass surface rather than black] → intended; the panel follows the theme-aware tab colors.
- [Chat tests assert `--chat-canvas: transparent`] → keep that assertion and assert the new composite.
- [Any other consumer of the removed tokens] → grep before removal; the proposal records the expected absence.

## Migration Plan

- Pure visual change; no data migration. Existing installs and persisted panel/chat state are untouched.
- Rollback: restore the previous two CSS lines and the `'regular'` argument; the deleted token can be restored from git history.
- Verification: theme-token and chat CSS tests, then a live dark/light pass on docked and floating chat with glass on, Reduce Transparency on, and fullscreen.
