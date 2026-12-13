# Design

## Context

Permission flow today lives entirely in `main.ts`: `installPermissionHandler` (`main.ts:1657`) prompts per request and caches decisions in a module-level `Map` (`main.ts:1597`); `hardenWebSession` (`security.ts:18`) installs a second, silent handler. Both target `persist:web` (installed at `main.ts:4370` and `main.ts:5045`) and the agent partition (`main.ts:2693-2694`), so the effective policy depends on startup order. The Shell renders one modal from one state slot (`Shell.tsx:215-227`). Preferences persistence already exists for the app (`app-preferences.json`, `main.ts:1202-1260`) and is profile-scoped because `userData` is per profile.

See proposal.md for motivation and the new/modified specs for required behavior.

## Goals / Non-Goals

**Goals:**
- One authoritative permission pipeline per session, installed once, before any page view exists.
- Durable, reviewable decisions for the shared identity; ephemeral decisions for isolated partitions.
- A queue rendering that cannot lose or overwrite pending requests.

**Non-Goals:**
- Changing the static allowlist contents.
- Changing `window.open` / popup handling (hijack behavior is a separate concern).
- Per-site granular clear-data UI; clearing remains all-or-nothing for the shared identity.
- Permission UI for the chat/copilot surfaces; scope is page-tab web sessions.

## Decisions

### 1. New `permissions.ts` module owns policy, queue, and store

Move the allowlist, pending queue, decision store, and handler installation into a dedicated desktop-main module. `hardenWebSession(partition, scope)` installs the unified handler instead of the silent one; the two legacy `installPermissionHandler` calls in `main.ts` are removed. Scope is either `shared` (profile-backed store) or `ephemeral` (in-memory store discarded with the partition).

Alternative considered: keep the silent vs. prompting split per partition. Rejected — it is the source of the startup-order bug, and isolated partitions also deserve prompts (just not durable ones).

`setPermissionCheckHandler` stays synchronous and allowlist-only (returns `false` for everything else) so no synchronous code path can block on the queue; only `setPermissionRequestHandler` enqueues.

### 2. Decisions persist in `app-preferences.json`

Add `sitePermissions: SitePermissionDecision[]` (`{ origin, permission, allowed, decidedAt }`) to the existing preferences file. Validation on load: origin must parse as `http:`/`https:`, permission must be a known Chromium permission string, `allowed` boolean; drop anything else. Cap the list (e.g., 200 entries, oldest evicted) so rotation-heavy sites cannot grow it unboundedly.

Alternatives: separate `site-permissions.json` (extra IO plus a second migration story for no benefit); SQLite via `vfs` (cross-process dependency for a tiny list). The preferences file already has profile isolation and atomic-write patterns to copy from `browserSessionPath()` (`main.ts:686`).

### 3. Main process is the queue authority; Shell renders the head

`pendingPermissions` becomes an ordered list. The main process sends a queue snapshot `{ current, pending }` on every enqueue/resolve; the Shell renders `current` with a pending count and answers by id. Timeout (30 s) resolves the head as denied with `source: 'timeout'`, does not write a decision, and advances the queue. This keeps every pending request observable and removes the overwrite bug without shipping a multi-modal UI.

Alternative considered: batch panel listing all pending requests. Better for many simultaneous origins, but adds selection/ordering UX for a rare case; the sequential queue with a count satisfies the spec and can grow into a list later without changing the wire format.

### 4. New IPC surface for listing and revoking decisions

- `desktop:permission-decisions-list` → `{ decisions: SitePermissionDecision[] }`
- `desktop:permission-decisions-revoke` → `{ origin, permission }` (validated) → `{ ok }`
- `desktop:permission-decisions-clear` → `{ ok }`

All handlers use `isTrusted(event)` and the same origin/permission validation as the loader. Revocation does not reload tabs and does not touch cookies; `clearSiteData` (`main.ts:3538`) additionally clears `sitePermissions` in the persisted preferences, matching the modified `desktop-login-session` requirement.

### 5. Settings card in the 通用 tab via existing console patterns

Render the 站点权限 card in the 通用 tab using the console's existing card/list patterns and stable test ids, following the deferred-rendering rules of the settings tab bar. Revocation is optimistic in the UI and reports failures through the existing shell error surface.

### 6. i18n through the shared locale package

New keys for queue title/pending count, timeout note, settings card title/columns, and revoke/clear confirmations go in `packages/i18n/src/locales/{zh,en}.ts` with parity enforced by `scripts/check-i18n-parity.ts`.

## Risks / Trade-offs

- [Persisted deny locks a site after a misclick] → Timeout denials are never persisted; the settings card provides per-entry revoke and clear-all; confirmation strings spell out the effect.
- [Preferences file growth] → 200-entry cap with oldest-first eviction; entries are small and validated on load.
- [Behavior change after upgrade: users re-see prompts once] → Expected and one-time; no migration of the in-memory map is possible or needed.
- [Queue ordering under bursts] → FIFO by arrival; bursts resolve in order without loss; answering requires one click per request, acceptable for the rare multi-origin case.
- [Isolated partitions now prompt (previously silent allowlist)] → Intentional: silent allows were inconsistent with the shared identity; ephemeral decisions still avoid repeat prompts within a run.
- [Two views could both send responds] → Ids are single-use; `resolvePermission` returning `permission-not-found` is surfaced as a shell error, not a crash.
