# Proposal

## Why

Capturing login-walled pages (video sites, social feeds) triggers the app's "权限请求" modal repeatedly and never seems to end. Live reproduction on the development profile showed three compounding causes:

1. Permission decisions are cached in memory, keyed by `origin|permission` (`main.ts:1597`). Media and auth hostnames rotate per session, every new origin prompts again, and app restarts or "清除站点数据" (`main.ts:3544`) wipe the cache entirely.
2. The Shell holds a single modal slot (`Shell.tsx:215-219`). Concurrent requests from several page/iframe origins within milliseconds overwrite each other; hidden requests stay pending until the 30 s timeout, so closing one modal is immediately followed by the next.
3. `persist:web` receives two competing permission handlers depending on startup order — `installPermissionHandler` (`main.ts:4370`, prompts) and `hardenWebSession` (`main.ts:5045`, silent allowlist). Behavior differs between top-level and iframe requests, and the user has no screen to review or revoke granted permissions.

The result is user-visible: a popup that feels impossible to close, on exactly the pages this product exists to capture.

## What Changes

- Persist site permission decisions (`origin|permission → allow/deny`) per profile so restarts, captures, and rotating origins do not re-prompt for already-answered permissions.
- Replace the single-slot modal with a request queue: every pending request is visible, answered one at a time (or dismissed), and never silently overwrites another.
- Remove the double handler installation on `persist:web`; one unified handler applies the static allowlist silently and queues everything else instead of racing with a second handler.
- Add a "站点权限" surface in 设置 (通用 tab) listing stored decisions with per-entry revocation and a clear-all action; 清除站点数据 continues to clear all decisions and now says so.
- Keep deny-by-timeout semantics but make the timeout outcome explicit in the queue UI rather than a silent dismissal.

## Capabilities

### New Capabilities

- `desktop-site-permissions`: owns the lifecycle of site permission requests in page tabs — static allowlist, prompt queue semantics, per-profile decision persistence, timeout behavior, and the revocation surface.

### Modified Capabilities

- `desktop-login-session`: the "Session data control" requirement extends clearing site data to include stored permission decisions, and decision persistence survives restarts alongside the shared web identity.
- `desktop-options-console`: the "Settings configuration tabs" requirement gains the 站点权限 surface inside the 通用 tab (surface appears in exactly one tab, stable test ids, deferred rendering rules).

## Impact

- `packages/desktop/src/main.ts` — permission handler installation, persistence load/save, clear-site-data path, IPC for listing/revoking decisions.
- `packages/desktop/src/security.ts` — `hardenWebSession` becomes the single handler owner or delegates to the shared permission module.
- `packages/desktop/src/ipc/contract.ts`, `packages/desktop/src/preload.ts` — new IPC channels for listing and revoking stored decisions.
- `packages/ui/src/shell/Shell.tsx` — permission modal becomes a queue with current + pending count.
- `packages/ui/src/settings/*` (通用 tab) — 站点权限 card with decisions list and revoke action.
- `packages/i18n/src/locales/{zh,en}.ts` — new strings (queue title, pending count, settings card, revocation confirmations).
- Existing in-memory `permissionDecisions` map in `main.ts` is replaced by a profile-backed store.
- No change to the static allowlist contents (`fullscreen`, `clipboard-sanitized-write`) and no change to popup/`window.open` handling.
