# Proposal

## Why

Users already store site credentials in the macOS Keychain (Safari and iCloud Passwords), but Trove cannot use them: the official Bitwarden extension cannot run inside Electron page views, and a full Bitwarden integration (self-hosted server, login, sync, SDK license) is far heavier than the problem requires. Reading the system credential store read-only removes the copy/paste step for the most common browser chore without adding a server, an account, or a new secret store.

## What Changes

- Add a read-only credential source backed by macOS Keychain internet-password items (`/usr/bin/security find-internet-password`). Trove never stores, edits, or syncs credentials.
- Detect login forms and show a small lock affordance next to the password field into which the user types; activating it lists the frame host's known accounts and fills after the user chooses one.
- Add a password-field context menu entry on user page tabs as a fallback: right-clicking a password input offers "填充登录" with the site's known accounts; choosing one fills the form's username and password.
- Load one sandboxed, context-isolated content preload for the affordance and its narrow IPC only; it exposes no page-world API and ignores synthetic activation.
- Keep a non-secret local index of `host → username[]` so the account list can include multiple accounts for a site. Passwords are never written to this index.
- Add a General-settings card with a "从 macOS 钥匙串填充登录" switch. The feature is opt-in and disabled by default.
- Scope: HTTPS pages only, top-level and iframe forms, exact-host matching (single `www.` normalization), no automatic submit.
- Explicit non-goals: saving/updating passwords, password generation, TOTP, passkeys, cross-device sync, importing Chrome profiles/cookies/passwords, and any full vault UI.

## Capabilities

### New Capabilities

- `desktop-keychain-autofill`: read-only macOS Keychain credential lookup and login-form autofill behavior, including opt-in gating, host matching, fill semantics, and authorization/error handling.

### Modified Capabilities

- `desktop-options-console`: the 通用 settings tab gains the macOS Keychain autofill card and toggle; the tab mapping requirement is updated accordingly.
- `desktop-browser-shell`: page views may load the app-approved, sandboxed credential preload with its narrow IPC while keeping Node disabled and no page-world API.

## Impact

- `packages/desktop/src/credentials/` — new module: async keychain reader, non-secret username index, fill-script builder, request gate and affordance layout helpers.
- `packages/desktop/src/content-preload.ts` — sandboxed page-view preload that renders the lock affordance, lists accounts, and fills after authorization.
- `packages/desktop/src/main.ts` — credential IPC handlers (state/list/fill) with frame-origin and tab-owner verification, preference broadcasts, and the context-menu fallback.
- `packages/desktop/src/security.ts` — attaches the credential preload to page views.
- `packages/desktop/src/ipc/contract.ts`, `packages/desktop/src/preload.ts`, `packages/ui/src/bridge/types.ts` — additive `keychainAutofill` preference and one setter channel.
- `packages/ui/src/sections/settings/SettingsPage.tsx` — General-tab card; `packages/ui/src/sections/settings/SettingsTabs.tsx` unchanged.
- `packages/i18n` catalogs (zh-CN/en) — new native and settings strings; i18n parity check must stay green.
- Runtime dependency: macOS `/usr/bin/security` only; no new npm packages. Tests use a temporary keychain, never the user's login keychain.
