# Proposal

## Why

When the active page is still loading, clicking the address bar and typing makes the suggestion dropdown collapse almost immediately and the field's text keeps snapping back to the loading page's URL. The user describes the address bar as unstable while a page loads, which makes it painful to recover from a slow or wrong navigation.

## What Changes

- The omnibox gains an explicit **address-editing session** owned by the chrome view instead of being inferred from raw DOM focus. While the session is active, navigation snapshots never rewrite the field and the suggestion overlay stays alive.
- Page-initiated lifecycle noise no longer dismisses the overlay: a page's own load start, redirect, title updates, or script-driven focus (`window.focus()`/autofocus) MUST NOT close an open suggestion list or steal the editing session.
- Dismissal becomes user-intent based: accepting a suggestion, submitting, Escape, a real click or keystroke into page content, tab/section switch, or window deactivation.
- Navigation snapshots published by the main process are deduplicated so load events stop re-rendering the toolbar/address field when nothing user-visible changed.
- **BREAKING** (behavioral): the previous rule "any navigation start hides suggestions" is narrowed. Only a navigation the user starts through the address bar hides it; page-driven loads no longer do.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `desktop-omnibox`: changes the overlay visibility triggers and adds an address-editing session requirement that keeps the draft and suggestions stable while the active page loads.

## Impact

- `packages/ui/src/shell/Shell.tsx` — session-gated address sync, blur-grace close logic, focus recovery.
- `packages/ui/src/shell/omnibox-state.ts` — new pure decision helpers for session/sync/close, with tests in `packages/ui/test/omnibox-state.test.ts`.
- `packages/desktop/src/main.ts` — stop hiding the overlay on page `did-start-loading` and content `focus`; track the session and dismiss on real page input; dedupe navigation publishes.
- `packages/desktop/src/browser/` — small extracted helpers (session/page-input decision, navigation snapshot comparison) with tests under `packages/desktop/test/`.
- No dependency, IPC-contract-breaking, or storage changes; existing IPC channels stay valid (one additive session signal may be needed).
