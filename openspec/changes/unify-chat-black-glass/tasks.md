# Tasks

## 1. Chat glass surface tint

- [x] 1.1 In `packages/ui/src/chat/styles.css`, paint the glass-mode chat root with `var(--glass-panel-tint)` (keeping the body transparent and `--chat-canvas` transparent so nested insets do not stack a second tint); verify `pnpm vitest run packages/ui/test/theme-tokens.test.ts` passes with the new surface assertion.
- [x] 1.2 Remove the unused `--glass-chat-tint` from `packages/ui/src/theme/tokens.ts` (type, both palettes, `CSS_VAR_MAP`), all three `global.css` blocks, and the pinning test; verify the CSS-variable contract test stays green and no `glass-chat-tint` reference remains in `packages/ui/src`.

## 2. Floating window material

- [x] 2.1 Drop the `'regular'` style override in `packages/desktop/src/chat-host/chat-window.ts` so the floating window uses the window's clear material; verify `pnpm exec tsc -p packages/desktop/tsconfig.json --noEmit` and `pnpm vitest run packages/desktop/test/glass.test.ts` pass.

## 3. Integration verification

- [x] 3.1 Run `pnpm test`, `pnpm lint`, and `pnpm build` and confirm they pass.
- [x] 3.2 Live pass on an isolated test-profile instance: docked chat and floating chat both show the black panel tint in dark theme and the light variant in light theme, floating no longer looks frosted, message cards and the composer stay legible, and the opaque fallback still holds with glass disabled.

## Workflow follow-up

- Run `openspec validate unify-chat-black-glass` before archive.
- Archive after review; the deleted `copilot-blur-material` change no longer exists to archive.
