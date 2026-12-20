# Tasks

## 1. Reproduce and characterize

- [x] 1.1 Add a throwaway local slow-page server script (delayed response chunks and a page that calls `window.focus()` after load) under a scratch path outside tracked sources; verify it serves a page that keeps the spinner active for several seconds and reports an autofocus attempt
- [x] 1.2 Run the desktop app in the `development` profile against that page: click the address bar mid-load and type; record which signal closes the overlay (main `did-start-loading`, content `focus`, or a blur) so the fix is validated against the real trigger; delete the scratch server afterwards

## 2. Chrome address-editing session

- [x] 2.1 Extend `packages/ui/src/shell/omnibox-state.ts` with pure helpers for session gating (nav-sync suppression while a session is active; chrome pointer-down outside the address field ending the session) and verify new cases in `packages/ui/test/omnibox-state.test.ts` pass
- [x] 2.2 Replace the `addressFocused`-only gating in `packages/ui/src/shell/Shell.tsx` with an `omniboxSession` ref: start on focus/`Cmd+L`, end on submit, accept, Escape, outside pointer-down, window blur, tab switch, or `omniboxClosed`; verify nav publishes no longer rewrite the draft mid-session
- [x] 2.3 Remove the 150 ms blur timer as a session-ending mechanism and resync the field to the elided committed URL only when the session ends; verify the overlay survives a simulated overlay focus bounce and late refocus
- [x] 2.4 Declare the session to the main process via a sender-gated `omniboxSession` bridge call and subscribe the chrome renderer to `omniboxClosed`; verify `pnpm --filter ui test` and the bridge contract test cover the new call

## 3. Main-process overlay lifetime

- [x] 3.1 Remove `hideOmniboxOverlay()` from the content `did-start-loading` handler and delete the bare content `focus` hide in `packages/desktop/src/main.ts`; verify with `pnpm --filter desktop test` that no existing omnibox test regresses
- [x] 3.2 Add a pure page-input/session decision helper in `packages/desktop/src/browser/` (real page input ends the session and hides the overlay; focus without preceding input re-asserts chrome focus) and verify `packages/desktop/test/omnibox-session.test.ts` covers both branches
- [x] 3.3 Wire the helper into `wireContentEvents` with an input guard on the active content view while a session is active, re-sending `omniboxClosed` to the chrome renderer whenever the overlay hides; verify with `pnpm --filter desktop test`
- [x] 3.4 Register and sender-gate the new `omniboxSession` IPC in `packages/desktop/src/main.ts`, preload, and `ipc/contract.ts`; verify `packages/desktop/test/ipc-contract.test.ts` and `packages/desktop/test/sender-gate.test.ts` pass

## 4. Navigation publish deduplication

- [x] 4.1 Extract a pure merge/compare helper for `NavigationState` into `packages/desktop/src/browser/navigation-state.ts` and verify `packages/desktop/test/navigation-state.test.ts` covers identical-snapshot suppression and per-field changes
- [x] 4.2 Use the helper in `publishState` so identical snapshots skip both the state and tabs broadcasts; verify `pnpm test` and `pnpm lint` pass

## 5. Integration verification

- [x] 5.1 With the slow page from task 1: click the address bar mid-load and type — the URL text never flickers, the suggestion list stays until a user action, and the final URL appears only after the session ends
- [x] 5.2 Verify dismissal paths manually: click page content, press Escape, accept a suggestion, submit with Enter/Alt+Enter, switch tabs, and blur the window — each ends the session and hides the overlay exactly once
- [x] 5.3 Verify the page autofocus case: a page that calls `window.focus()` on load does not steal keyboard input from the address bar during a session, and typing continues to reach the field
- [x] 5.4 Run `pnpm test` and `pnpm lint` from the repo root and confirm both pass

## Workflow follow-up

- Archive the change after review and manual verification; sync the delta into `openspec/specs/desktop-omnibox/spec.md`.
