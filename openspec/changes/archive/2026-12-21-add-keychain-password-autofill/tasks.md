# Tasks

## 1. Preference and IPC plumbing

- [x] 1.1 Add `keychainAutofill: boolean` (default `false`) to `AppPreferences`, persist it through `persistAppPreferences`, and add the `desktop:app-set-keychain-autofill` channel with a validating handler. Verify with a unit test for the default value and `pnpm --filter desktop exec tsc -p tsconfig.json --noEmit`.
- [x] 1.2 Expose the setter through `preload.ts` and `packages/ui/src/bridge/types.ts`. Verify the UI package type-checks (`pnpm --filter ui exec tsc -p tsconfig.json --noEmit`).

## 2. Credentials module

- [x] 2.1 Create `packages/desktop/src/credentials/host-match.ts` with host canonicalization (lowercase, single leading `www.` stripped) and HTTPS-only gating, with unit tests covering `www`, subdomains, ports, and `http:` rejection.
- [x] 2.2 Create `packages/desktop/src/credentials/account-index.ts` implementing the per-host non-secret username index (atomic temp+rename write, dedupe, per-host cap) with unit tests for growth, dedupe, and corrupt-file recovery.
- [x] 2.3 Create `packages/desktop/src/credentials/keychain.ts` with an availability check (darwin + `/usr/bin/security`) and an async `readInternetPassword({ server, account, keychainPath? })` that uses `execFile` (never `spawnSync`), strips the trailing newline, and maps exit 44 to `null`. Verify with tests that build a temporary keychain (`security create-keychain` plus `add-internet-password`) and are skipped on non-macOS.
- [x] 2.4 Add error mapping for cancel/denial/timeout/unavailable to typed results (no thrown secret-bearing strings). Verify with unit tests for each mapped outcome.

## 3. Fill engine

- [x] 3.1 Create `packages/desktop/src/credentials/fill-script.ts` that builds the in-page fill script: pick the form's first visible password input, derive the username input by `autocomplete`/type/DOM order, set values through the native prototype setter, dispatch `input` then `change`, and never submit. Verify with unit tests asserting the script text contains no submit call and uses the native setter path.
- [x] 3.2 Add the main-process fill executor that targets `params.frame` (falling back to the main frame) with `userGesture=false`, passes `JSON.stringify` values, and redacts failures. Verify with a mocked `WebContents` unit test and a manual run on the local test page.

## 4. Context menu integration

- [x] 4.1 Extend `showPageContextMenu` to asynchronously assemble a localized "填充登录" submenu when the preference is on, the tab is a user page tab, the URL is HTTPS, and `params.formControlType === 'input-password'`; list form/index accounts and show a disabled "no saved login" entry when none exist. Verify by manual right-click on the local HTTPS test page and by asserting the gate order in a unit test.
- [x] 4.2 Wire selection to the fill executor, update the account index after a successful fill or observed username, and show a localized native error dialog on cancel/denial/timeout. Verify the cancel path manually (deny the macOS prompt) and confirm fields are unchanged.

> Verified 2026-12-21 via `packages/desktop/scripts/manual-verify-demo.mjs` (isolated profile + temp keychain + self-signed HTTPS fixture) with real-mouse steps performed by the user: right-click on the password field opened the native menu with 「填充登录 → tester」 (screenshot-confirmed; Electron popup NSMenus are invisible to AX scans from the harness context, so menu presence was proven via region `screencapture`), selecting tester filled `menu-p4ss` with `window.__submits === 0`, and the Escape-cancel path left both fields empty with zero submits. Gate order covered by `test/keychain-menu.test.ts`. Deviation: cancel was exercised via menu Escape rather than denying the Keychain authorization prompt (denial mapping is unit-tested in 2.4/6.2).

## 5. Settings UI and localization

- [x] 5.1 Add the "从 macOS 钥匙串填充登录" card and switch to the 通用 tab, wired to `keychainAutofill`, with a short note that macOS may ask for Keychain access. Verify the toggle in the running UI and confirm it persists across restart.
- [x] 5.2 Add zh-CN and en strings for the settings card and native menu/error text. Verify `pnpm i18n:check` and `node scripts/check-i18n-literals.mjs` pass.

## 6. Integration verification

- [x] 6.1 Run `pnpm lint`, `pnpm format:check`, and `pnpm test` and confirm all pass.
- [x] 6.2 Run a manual end-to-end check with a temporary keychain and a local HTTPS test page: enable, fill, cancel, HTTP rejection, agent-tab exclusion, and restart persistence. Confirm the real login keychain and production data were never read.
- [x] 6.3 Document the feature and its opt-in/prompt behavior in the root `README.md` and verify the described steps match the shipped UI.

## 7. Content preload and credential IPC

- [x] 7.1 Add `desktop:keychain-autofill-state`, `desktop:keychain-fill-list`, and `desktop:keychain-fill` channels plus the `desktop:keychain-autofill-changed` event to the contract, and extract a pure request gate (preference, user page tab, HTTPS frame URL) with unit tests for each rejection.
- [x] 7.2 Implement the main-process handlers: state returns the localized label set and never reads the Keychain; list derives the host from `event.senderFrame.url`, records the observed username, and returns accounts; fill reads the Keychain asynchronously and returns credentials only to the requesting frame. Verify with unit tests for the gate and a temp-keychain integration test.
- [x] 7.3 Attach `content-preload.js` through `contentWebPreferences`, broadcast state changes on toggle, and confirm `tsc` emits the preload and the desktop package type-checks.

## 8. In-page lock affordance

- [x] 8.1 Implement the content preload detector: find the first visible password input and its username input, render a closed-shadow-root lock button anchored to the field, reposition on scroll/resize/mutations, and hide when out of view or disabled. Verify live on a login page and confirm no Keychain access occurs on render.
- [x] 8.2 Implement the account surface: activation lists accounts, choosing one fills through native setters without submitting, Escape/outside click dismisses, and synthetic (untrusted) events are ignored. Verify live and confirm the page cannot trigger a fill via script.
- [x] 8.3 Add zh-CN/en labels for the surface states (fill, no saved login, denied, not-found, timeout, unavailable) and verify `pnpm i18n:check` passes.

## 9. Integration verification

- [x] 9.1 Run `pnpm lint`, `pnpm format:check`, and `pnpm test` and confirm all pass.
- [x] 9.2 Run a live end-to-end check in an isolated profile: the lock appears only on HTTPS login forms, lists accounts, fills after authorization, hides on agent/internal/disabled tabs, and never prompts before activation. Confirm no real login-keychain item was read without user consent.

## Workflow follow-up

- Archive the change after review.
- Verify the archived specs (`openspec validate --specs`).
