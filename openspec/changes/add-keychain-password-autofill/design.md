# Design

## Context

Page tabs are sandboxed `WebContentsView`s. The isolation requirement previously forbade any preload; this change amends it to allow exactly one app-approved, sandboxed credential preload with no Node and no page-world API ([desktop-browser-shell "Untrusted content isolation"](file:///Users/wuchu/Downloads/projecs/trove/openspec/changes/add-keychain-password-autofill/specs/desktop-browser-shell/spec.md)). The app already builds a native page context menu in [main.ts:3095](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L3095), shells out to `/usr/bin/security` for provider secrets ([keychain.ts:41](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/agent/providers/keychain.ts#L41)), and persists `AppPreferences` at [main.ts:1479](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/main.ts#L1479). See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**

- Reuse credentials the user already has in the macOS Keychain with no account, server, SDK, or bundled dependency.
- Show a field-anchored lock affordance automatically on login forms, without reading the Keychain until the user activates it.
- Keep page views sandboxed with no Node and no page-world credential API; the preload exposes only the affordance.
- Leave a seam for future sources (write-back store, alias matching) without changing this contract.

**Non-Goals:**

- Writing, updating, generating, importing, or syncing credentials.
- TOTP, passkeys, notes/cards, or a vault management UI.
- Automatic submit or filling without an explicit activation.
- Reading Chrome `Login Data`, cookies, or any Chrome profile.
- An address-bar credential badge in this change.

## Decisions

### D1: Source is the system Keychain, read through `security`, asynchronously

Use `security find-internet-password -s <host> -a <user> -w` in a child process. Alternatives: Bitwarden SDK/CLI (server, login, license, ~30–60MB), reading `Login Data` (Chrome-only, decrypt path), or reimplementing the Bitwarden protocol (not acceptable for secrets). The system Keychain is already populated for Safari/iCloud users, is OS-protected, and needs no login flow.

Reads MUST use async `execFile` with a generous timeout (≈30 s, the user may be answering a macOS prompt). `spawnSync` is forbidden here: it would freeze the entire main process while the authorization dialog is open.

### D2: Entry point is a field-anchored in-page affordance, with a context-menu fallback

The credential preload detects a visible password input, renders a closed-shadow-root lock button next to it, and opens an in-page account surface on activation. The native context menu stays as a fallback. Alternatives considered: a native overlay view anchored to the field (rejected: scroll/zoom/iframe positioning complexity), an address-bar badge (rejected for this change: not field-anchored).

The preload is sandboxed, context-isolated, Node-free, and exposes no page-world API. Activation handlers ignore events whose `isTrusted` is false, so page script cannot synthesize a click that triggers a Keychain read. The preload is attached by `contentWebPreferences`, and subframe delivery is enabled so iframe login forms get their own affordance; sandbox mode keeps Node out of every frame.

### D3: Exact-host matching, no domain widening

Candidate servers are the frame's HTTPS hostname and, if present, the same host without a single leading `www.`. No parent-domain, subdomain, wildcard, or public-suffix logic in v1: a wrong match leaks a password to the wrong origin. Using the frame's own URL (not the top-level page URL) makes iframe logins resolve to the frame's origin. Alternatives: eTLD+1 via a PSL dependency (adds a dependency and lookalike risk), suffix heuristics (unsafe).

### D4: Account discovery uses the form, then a non-secret index

`security` has no "list all items for a server" command. The account list is built from the username input in the same form (`autocomplete=username`, `email`, `tel`, or the text input preceding the password field in DOM order), then usernames previously observed for that host in a local index. If both are empty, the surface shows a "no saved login" state and does not read the Keychain.

The index lives at `userData/keychain-autofill-index.json` as `{ [host]: string[] }`. It never contains passwords, is written atomically (temp + rename), and is capped per host (20) to prevent unbounded growth. The observed username is recorded when the account list is requested.

### D5: Fill inside the requesting frame, with native setters, without submit

The chosen credential is returned by the main process to the preload of the **same frame** via a narrow invoke; the preload fills the form's username and password inputs through the prototype's native `value` setter and dispatches `input` then `change` (React/Vue controlled inputs need this). It never calls `submit()`, `requestSubmit()`, or Enter. The password is interpolated only in memory, never logged.

### D6: Preference and IPC are additive

Add `keychainAutofill: boolean` (default `false`) to `AppPreferences`, one setter channel (`desktop:app-set-keychain-autofill`), and a bridge method for the settings UI. The preload uses three narrow channels: state, list, and fill. The main process derives the host from `event.senderFrame.url` for list/fill, requires a user-owned page tab with the preference enabled, and rejects everything else. Toggling the preference broadcasts the new state to open page tabs; enabling never reads the Keychain.

### D7: Failure handling is surface-based and localized

Main returns localized labels and typed reasons to the preload; the preload renders "no saved login", authorization denial, not-found, timeout, and unavailable states inside the account surface. The context-menu path keeps its native error dialog. Trailing newlines from `-w` are stripped. `security` exit 44 maps to "item not found".

### D8: Test seam avoids the real keychain

`readInternetPassword` accepts an optional keychain path that tests pass through to `security`'s trailing keychain arguments. Tests create a temporary keychain (`security create-keychain`), add internet-password items, exercise read/cancel/unavailable paths, and delete it. No test reads the login keychain. Non-production profiles may point the app at a temporary keychain through `TROVE_KEYCHAIN_PATH` for live end-to-end checks; production ignores it. Request gating and affordance behavior are verified through pure helpers plus a live page.

### D9: Affordance lifecycle and styling

The preload resolves a target (first visible password input, using the click point when available), positions a fixed lock button near the field's trailing edge, and repositions it on scroll, resize, and DOM mutations (debounced). It hides when the field leaves the viewport. Styles are applied through the shadow root and element CSSOM to stay isolated from page CSS and tolerant of page CSP. The dropdown closes on outside pointer-down and Escape.

## Risks / Trade-offs

- **ACL binds to `/usr/bin/security`, not Trove** → documented in the settings card; acceptable for a read-only v1, and the reason a future write path should use a native keyring bound to the app's signature.
- **macOS prompt on first read per item; iCloud items may require Touch ID** → async read keeps the UI alive; cancellation is a normal, non-destructive outcome.
- **The page preload is new attack surface** → sandboxed, context-isolated, Node-free, no page-world API; activation ignores synthetic events; main binds every read to the frame URL and a user page tab; the closed shadow root keeps the UI out of page CSS/JS reach.
- **Page script can hide or cover the affordance** → detection re-runs on mutations/scroll and can re-attach; covering it cannot read credentials.
- **Custom login widgets (non-`input-password`)** → not detected; no affordance appears.
- **Multiple password forms in one document** → v1 anchors the first visible password field; ambiguous pages may need field-specific anchoring later.
- **CSP or page styles interfering with the overlay** → styles are scoped in the shadow root and applied through CSSOM; if a page blocks style injection, the affordance may render unstyled.
- **Stale index usernames** → a listed account may no longer exist; lookup returns "not found" in the surface.
- **`security` output is line-based** → strip only the trailing newline, preserve inner characters.

## Migration Plan

No data migration. Ship the feature disabled; enabling is a preference write. Rollback is disabling the preference or reverting the change; the index file is inert if the feature is absent. Existing session, permission, and keychain namespaces are untouched.

## Open Questions

- Whether a later phase adds an address-bar key badge or parent-domain matching behind a public-suffix list.
- Whether to expose "复制密码" or TOTP as separate follow-ups.
