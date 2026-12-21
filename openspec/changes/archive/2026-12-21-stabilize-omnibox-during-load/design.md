# Design

## Context

The address input lives in the chrome `WebContentsView`, suggestions render in a separate trusted overlay view, and the loaded page runs in its own view. Visibility of the overlay is currently decided in three places that do not share a concept of "the user is editing the address": the UI's DOM focus state, `did-start-loading` on the content view, and the content view's `focus` event. During a page load these fire from page/Chromium activity, not user intent. See `proposal.md - Why` and the specs delta for the required behavior.

Constraints that shape the approach:

- Overlay dismissal must stay in the main process because the overlay is a separate view that the chrome renderer cannot hide directly.
- Page script focus (`window.focus()`, autofocus) and genuine user clicks both surface as content focus; the app must tell them apart.
- The overlay view on macOS can briefly move focus away from the address input (already documented in `omnibox-state.ts`), so raw blur cannot mean "session over".
- Existing IPC channels are sender-gated and covered by contract tests; any addition must follow that pattern.

## Goals / Non-Goals

**Goals:**

- One owner for the address-editing session: the chrome renderer declares it, the main process honors it when deciding overlay visibility.
- Page load lifecycle and page-initiated focus can never end the session or rewrite the draft.
- Explicit, testable dismissal signals instead of timers racing page events.

**Non-Goals:**

- Suggestion ranking, overlay visuals/geometry, permission bubble behavior, capture panel, and internal-route handling stay unchanged.
- No changes to navigation resolution, history recording, or search engines.
- Not building a general focus-guard framework; only the address bar needs it.

## Decisions

### 1. Explicit session state in the chrome renderer

Replace `addressFocused` gating with an `omniboxSession` ref that starts on address focus / `Cmd+L` and ends only on: submit, suggestion acceptance, Escape, chrome pointer-down outside the address field, window deactivation, tab/section change, or a main-process `omniboxClosed` signal.

While the session is active, the navigation-sync effect never writes the field, so mid-load URL/title publishes cannot reset or re-elide the draft. `addressFocused` is still tracked for styling/selection but no longer decides whether nav updates apply.

*Alternative considered:* keep DOM focus as the source of truth and debounce harder. Rejected: focus churn is initiated by the page and the overlay, so any focus-derived rule can be defeated by them.

### 2. The main process learns the session, it does not infer it

Add one additive IPC call (`omniboxSession { active }`) from the chrome renderer, sender-gated like the other omnibox channels. Main stores it and only hides the overlay for page-driven events when no session is active. `hideOmniboxOverlay()` additionally notifies the chrome renderer (`omniboxClosed`), so the UI ends its session whenever main closes the overlay, whatever the reason.

*Alternative considered:* inferring the session from `omniboxQuery`/`omniboxClose` traffic. Rejected: sessions exist even when a query yields no suggestions, and inference would misclassify the moment between focus and the first query.

### 3. Page-initiated focus is not user intent

Stop hiding the overlay from `did-start-loading` and from the content view's bare `focus` event. Instead, while a session is active, attach a page input guard on the active content view (same `input-event` / `before-input-event` pattern the permission bubble already uses):

- A real pointer or keyboard event on page content ends the session and hides the overlay.
- A content `focus` with no preceding page input in the guard window means the page script stole focus: main re-asserts `chromeView.webContents.focus()` and keeps the overlay.

*Alternative considered:* rely on the chrome renderer's blur alone. Rejected: a script focus steal also blurs the input, so this cannot distinguish intent.

### 4. Navigation publishes are deduplicated

`publishState` merges a patch into the snapshot and always broadcasts. Extract a pure merge/compare helper (`packages/desktop/src/browser/navigation-state.ts`) and skip both the state and tabs broadcasts when the merged snapshot is unchanged. Load events then stop re-rendering the toolbar/address field when nothing user-visible changed.

### 5. Session closing is signal-based, not timer-based

The UI's 150 ms blur timer is removed as a session-ending mechanism; blur only ends the session if it is paired with an explicit signal (chrome pointer-down outside the field, window blur, or main's `omniboxClosed`). This removes the race where a late refocus arrives after the timer already closed the overlay.

*Trade-off:* if a future platform drops a real dismissal signal, the overlay could linger; the window-blur and outside-pointer signals cover the observable cases, and Escape remains.

## Risks / Trade-offs

- **Re-asserting chrome focus fights a genuine user click** → The page input guard checks real input first; re-assert only runs when no page input precedes the focus event, and it stops once the session ends.
- **New IPC channel drifts from the preload contract** → Add it to `ui-bridge-contract.test.ts` / `ipc-contract.test.ts` alongside the sender gate.
- **Deduplication hides a state change reviewers expect** → Compare the full merged snapshot (url, title, loading, back/forward, error, view), not a subset; unit-test identical and changed cases.
- **Removing `did-start-loading` dismissal changes the "navigation starts" contract** → The spec delta narrows it to user-initiated navigation; tasks include updating the archived behavior reference and manual checks for accept/submit paths.
- **Overlay linger after odd focus transitions** → Escape, window blur, and outside-pointer dismissal still work; acceptance hides the overlay before publishing navigation.

## Migration Plan

Single-step behavior fix; no data migration. Rollback is reverting the change commit; the removed guards are simple and isolated, and no persisted state depends on them.

## Open Questions

(none)
