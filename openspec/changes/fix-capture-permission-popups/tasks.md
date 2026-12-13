# Tasks

## 1. Permission pipeline module

- [x] 1.1 Create `packages/desktop/src/permissions.ts` owning the static allowlist, the FIFO pending queue, and the decision-store interface; verify with new `packages/desktop/test/permissions.test.ts` covering: allowlisted permission resolves without enqueue, two enqueues stay ordered, resolve-by-id removes only that entry
- [x] 1.2 Add the 30 s timeout path that resolves the head as denied with `source: 'timeout'` and writes no decision; verify in `permissions.test.ts` with fake timers that the next identical request re-enqueues
- [x] 1.3 Change `hardenWebSession` to accept a scope (`shared` | `ephemeral`) and install the unified handler; delete both `installPermissionHandler` call sites in `main.ts` (`:2694`, `:4370`); verify with a test asserting one request handler and one check handler per partition and a comment-free grep that `installPermissionHandler` no longer exists
- [x] 1.4 Make `setPermissionCheckHandler` allowlist-only (no queue interaction); verify in `permissions.test.ts` that a non-allowlisted sync check returns false while the request handler still queues

## 2. Decision persistence

- [x] 2.1 Extend `AppPreferences` with `sitePermissions` and a load-time sanitizer (http/https origins, known permission strings, boolean, 200-entry cap, oldest-first eviction); verify with new `packages/desktop/test/site-permissions-store.test.ts` covering invalid origins, unknown permissions, cap eviction
- [x] 2.2 Wire the shared decision store to `app-preferences.json` load/save and the ephemeral store for isolated partitions; verify tests show an allow decision answered automatically after a simulated reload and an isolated store never reading shared entries
- [x] 2.3 Extend `clearSiteData` (`main.ts:3538`) to clear persisted `sitePermissions`; verify in a desktop test that clearing removes decisions while revoking a single decision does not reload tabs (assert `webContents.reload` not called on the revoke path)

## 3. IPC surface

- [x] 3.1 Add `permissionDecisionsList`, `permissionDecisionsRevoke`, `permissionDecisionsClear` to `ipc/contract.ts` and `preload.ts`; verify `packages/desktop/test/ipc-contract.test.ts` and `ui-bridge-contract.test.ts` include the new channels
- [x] 3.2 Implement the three main-process handlers with `isTrusted(event)` plus origin/permission/boolean validation; verify with handler tests rejecting untrusted and malformed payloads and returning `ok` for valid revoke/clear
- [x] 3.3 Extend `packages/ui/src/bridge/types.ts` with the decision types and the queue snapshot type; verify `pnpm --filter ui build` type-checks

## 4. Shell queue rendering

- [x] 4.1 Send a queue snapshot (`current`, `pending`) from the main process on enqueue and resolve; replace the single `permission` state in `Shell.tsx` with queue state; verify with a new `packages/ui/test/permission-queue.test.tsx` where two requests show the first plus a pending count and answering advances to the second
- [x] 4.2 Render the timeout note when `source: 'timeout'` resolves the head and keep Escape = deny; verify in the same component test that Escape resolves the current request and the note text appears
- [x] 4.3 Remove the now-unused single-request event handling (`onPermissionResolved` id-matching) or adapt it to the snapshot; verify no dead listeners remain via grep and the component test passing

## 5. Settings 站点权限 card

- [x] 5.1 Add the card to the 通用 tab listing stored decisions with origin, permission, decision, per-entry revoke, and clear-all; verify with a new `packages/ui/test/site-permissions-card.test.tsx` covering listing, revoke callback, and clear-all confirmation
- [x] 5.2 Add the i18n keys to `packages/i18n/src/locales/{zh,en}.ts` (queue title, pending count, timeout note, card/columns, confirmations) and verify `tsx scripts/check-i18n-parity.ts` passes

## 6. Integration verification

- [x] 6.1 Reproduce the original scenario against a local fixture (top page plus two iframe origins requesting `notifications`) and verify: one queued modal with pending count, decisions persist across restart, revoke re-prompts; record the result in `packages/desktop/CAPTURE-CHECKLIST.md` under Local end-to-end
- [x] 6.2 Run `pnpm test`, `pnpm lint`, and `pnpm build`; verify all pass
