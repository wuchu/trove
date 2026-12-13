# Tasks

## 1. Tab identity state foundation

- [x] 1.1 Add `faviconUrl`, `audible`, `muted`, `secure`, and `pendingUrl` to `TabRuntime` (`packages/desktop/src/main.ts:601-611`) and populate them in `tabState()` (`packages/desktop/src/main.ts:720-742`), leaving `BrowserTabModel.TabRecord` unchanged; verify `pnpm build` compiles and `pnpm --filter desktop test` passes.
- [x] 1.2 Extend `BrowserTabState` (`packages/desktop/src/ipc/contract.ts:218-230`) with the five fields and re-export through `packages/ui/src/bridge/types.ts`; verify the `permission IPC surface` style contract test in `packages/desktop/test/ipc-contract.test.ts` gains a `tab identity fields` case asserting every field is published.
- [x] 1.3 Wire the new fields through `packages/desktop/src/preload.ts` and confirm the chrome view receives them; verified by `pnpm --filter desktop check:tab-strip`, which reads `window.desktop.tabsGetState()` in the built development-profile app and asserts every tab carries the five fields.

## 2. Favicon pipeline and placeholder

- [x] 2.1 Listen for `page-favicon-updated` in `wireContentEvents()` (`packages/desktop/src/main.ts:2559-2677`), store the first candidate on `TabRuntime`, and re-publish tabs through the existing debounced `publishTabs()`; verify a `packages/desktop/test/` case asserts a late icon arrival republishes without changing the title.
- [x] 2.2 Implement the main-process icon fetcher: `Session.fetch` on the shared `persist:web` session (`net.fetch` cannot target a partition in Electron 43), `nativeImage` resize to strip size, bounded LRU keyed by icon URL, and a failed-fetch tombstone; verify a unit test covers cache hit, failed fetch returning `null`, and LRU eviction.
- [x] 2.3 Add `IPC.tabFavicon` returning the cached data URL, gated by the same `isTrusted` check used by existing tab handlers (`packages/desktop/src/main.ts:3498-3539`), and expose `desktop.tabFavicon(url)`; verify untrusted senders are rejected in a test.
- [x] 2.4 Write a pure `tab-favicon-fallback` helper deriving a deterministic letter tile from the host, with the start page returning the application tile; verify unit tests cover empty host, unparseable URL, `www.`-prefixed host, and repeated-render stability.
- [x] 2.5 Render the identity slot in the tab strip (`packages/ui/src/shell/Shell.tsx:1002-1039`) using the fetched icon, the placeholder, or the application tile; verify a jsdom test in `packages/ui/test/` renders all three states from a stubbed `window.desktop`.

## 3. Loading, connection, and title fallback

- [x] 3.1 Move the loading indication into the identity slot as a spinner and delete the title-dimming rule (`.tab.loading .tab-title`, `packages/ui/src/styles/shell.css:186`); verify a jsdom test asserts a loading tab has no reduced-opacity title class and does render the spinner element.
- [x] 3.2 Add the non-secure connection marker for `http:` tabs and the stop/error state for a tab in its error state; verify the same jsdom suite covers secure, insecure, and error combinations.
- [x] 3.3 Fall back to the URL host when a page title is empty in `tabState()` (`packages/desktop/src/main.ts:720-742`) instead of the localized new-tab label, keeping the new-tab label only when no URL is parseable; verify a unit test asserts title-empty and URL-empty precedence.
- [x] 3.4 Add the new zh and en locale keys for the identity controls to `packages/i18n/src/locales/`; verify `pnpm i18n:check` passes (parity plus literal scan).

## 4. Audio indicator and muting

- [x] 4.1 Subscribe to `audio-state-changed` in `wireContentEvents()` and publish `audible`; verify a dev-profile check against a local page producing audio shows the tab as audible while it is not the active tab (run as part of 8.1's harness and the 8.3 live pass).
- [x] 4.2 Add `IPC.tabSetMuted` calling `setAudioMuted()` on the target tab without activating it, plus the preload and bridge method; verified by the channel-surface case in `ipc-contract.test.ts`, with the `activeTabId` assertion moved to 8.1 where a real `WebContentsView` exists.
- [x] 4.3 Render the audio control beside the title, with muted and playing states distinguishable and clickable independently of tab activation; verified by the `TabStrip audio control` jsdom suite in `packages/ui/test/tab-strip-identity.test.tsx`.
- [x] 4.4 Preserve the muted flag across renderer recovery by re-applying `setAudioMuted` from `TabRuntime.muted` in `configureContentView()` (the single path both `createTabRuntime` and `recoverTab` take); Chromium keeps the mute across ordinary navigations on the same `WebContents`, so recovery is the only case needing a re-apply. Verified by the harness in 8.1.

## 5. Strip sizing and motion

- [x] 5.1 Replace the fixed `.tab` width with `flex: 1 1 var(--tab-width-max)` plus a companion `width: var(--tab-width-max)` — the strip is shrink-to-fit and Chromium's intrinsic contribution ignores a definite flex-basis, so without the width a lone tab collapses to the floor — bounded by `--tab-width-max`/`--tab-min-width` (declared in `packages/ui/src/styles/tokens.css`). Verified by `check:tab-strip` in the built app: 1 tab = 230 px, 6 tabs = 184 px each without scroll, 21 tabs = 96 px each with the list scrolling.
- [x] 5.2 Add hover and active-state `background-color`/`color` transitions plus a `tab-enter` keyframe using `--motion-duration-*` and `--motion-ease-standard`. Sibling reflow is *not* tweened: flex grow/shrink results are not animatable properties, and the JS width pass that would tween them was rejected in design D5 — see D6, corrected during implementation. Verify visually in the dev profile that a created tab fades in instead of popping (8.3 live pass).
- [x] 5.3 Add the capture-dot pulse animation and extend the existing `prefers-reduced-motion` block to disable the `tab-enter` animation, the 5.2 transitions, and the pulse.
- [x] 5.4 Keep the glass-surface active-tab treatment (`body.window-glass .tab.active`) consistent with the new motion rules — `--glass-highlight` is a plain color, so the `background-color` transition covers both themes; verified by `check:tab-strip`: `body.window-glass` matches `getGlass().active`, and emulated `prefers-reduced-transparency: reduce` switches the chrome bands to the opaque tint.

## 6. Keyboard ownership

- [x] 6.1 Add a tab submenu to `packages/desktop/src/menu.ts` owning new-tab, close-tab, reopen-closed, duplicate, close-others, jump-to-tab 1-8, jump-to-last-tab, and next/previous tab; each item calls a main-process verb helper, and accelerator delivery is confirmed in the 8.3 live pass (native menus cannot be asserted from jsdom).
- [x] 6.2 Replace `role: 'close'` with the labelled close-tab item and add a distinct close-window action on both the macOS and non-macOS branches (the Window submenu uses minimize/zoom/front so it cannot re-register `Cmd+W`); behaviour — `Cmd+W` closes a tab, the sole start-page tab stays open, `Cmd+Shift+W` closes the window — is confirmed in the 8.3 live pass.
- [x] 6.3 Guard every menu-driven tab verb on `atBrowserDestination()` so tab actions are no-ops while a section view is active; the guard is a two-line early return with no unit seam, so it is exercised in the 8.3 live pass with 媒体库 active.
- [x] 6.4 Remove the renderer tab listeners from `packages/ui/src/shell/Shell.tsx` so each shortcut has exactly one owner; the surviving effect handles only Escape and overlay dismissal (existing UI suite stays green).
- [x] 6.5 Add left/right/Home/End traversal for the focused `role="tablist"` strip, clamping at both ends and moving focus with the selection; verified by the `TabStrip keyboard traversal` jsdom suite.
- [x] 6.6 Add localized labels for the new menu items in both catalogs; `pnpm i18n:check` passes, and the live language switch is confirmed in the 8.3 live pass.

## 7. Tab verbs and context menu

- [x] 7.1 Maintain a bounded in-memory stack of closed user-owned `http(s)` page tabs at `closeTab()` via `ReopenStack` (`packages/desktop/src/browser/reopen-stack.ts`), pushing `null` for agent tabs and clearing on `will-quit`; verified by `test/reopen-stack.test.ts` (LIFO, unusable URLs ignored, cap/eviction, clear).
- [x] 7.2 Reopen-closed is owned by the Tabs menu/`Cmd+Shift+T` rather than an extra IPC channel; `menuReopenClosedTab()` pops the stack and re-pushes when creation fails. Stack behaviour is unit-tested; the end-to-end URL/activation restore is confirmed in the 8.3 live pass.
- [x] 7.3 Duplicate is owned by the Tabs menu/`Cmd+Shift+D`; `duplicateTab()` inserts behind the source through `BrowserTabModel.add(record, afterId)`, with ordering verified by `test/tab-model.test.ts` and activation by the 8.3 live pass.
- [x] 7.4 Relative close (others/left/right) lives in `closeTabsAround()`, re-checking `tabClosable` per iteration and tolerating `last-tab`; the sole-start-page case is confirmed in the 8.3 live pass.
- [x] 7.5 `IPC.tabContextMenu` opens a native `Menu` at the cursor for the right-clicked tab without activating it; the handler lives in `createTabIdentityIpcHandlers()` and `test/tab-identity-ipc.test.ts` asserts an untrusted sender is rejected and the menu receives the addressed tab id.
- [x] 7.6 Render the `onContextMenu` trigger and the copy-address action; right-clicking a background tab does not activate it (verified by the `TabStrip context menu` jsdom case).
- [x] 7.7 Add locale keys for every context-menu and menu item in both catalogs; `pnpm i18n:check` passes.

## 8. Integration verification

- [x] 8.1 Extend the Electron tab harness `packages/desktop/scripts/check-tabs.cjs` to assert identity on a real `WebContentsView`: a declared favicon resolves to a data URL, an icon-less page publishes Chromium's implicit `/favicon.ico` probe whose resolution is `null` (renderer falls back to the domain tile), WebAudio makes the tab audible, muting a background tab leaves `activeTabId` unchanged, a replacement `WebContentsView` starts unmuted so `configureContentView()`'s re-apply is required, and a late `page-favicon-updated` republishes without changing the title; align its stale local record with `TabRecord` (it passed `kind` and returned `reason: 'pinned'`) and fix its masked exit code (`app.exit(ok ? 0 : 1)`). The untrusted-sender clause moved to `test/tab-identity-ipc.test.ts` because the harness cannot import `registerIpc()`. `pnpm --filter desktop check:tabs` exits green.
- [x] 8.2 Run the surrounding harnesses to prove nothing adjacent regressed; `check:app-tabs` was stale against the `tasks`→`automations` section rename and was repaired to target `automations`; `check:app-tabs`, `check:omnibox`, and `check:renderer` all pass.
- [x] 8.3 Exercise the strip in the built app (`pnpm --filter desktop check:tab-strip`, development profile, temporary `BMR_HOME`, local TLS fixture) covering identity slots, spinner, audio control, mute persistence, 1/6/20-tab widths, enter animation, glass/reduced-transparency, context menu, and the real menu actions (`Cmd+W` closed only a tab while the window survived, reopen/jump/new-tab fired). Steps and results are recorded in `packages/desktop/CAPTURE-CHECKLIST.md`; native key-equivalent dispatch itself is Electron's menu layer and is covered structurally by `check:tabs`.
- [x] 8.4 Confirm no regression in the surfaces this change deliberately did not touch: `git diff` shows no change to `packages/desktop/src/browser/session-store.ts`; the `browser-session`/`session-store` suites pass in the full run (including the empty-state and 20-page-cap cases), so restore semantics are unchanged; per-tab capture indicators, the permission queue, and AI tab tools were not modified.
- [x] 8.5 Run `pnpm lint`, `pnpm format:check`, and `pnpm test`; fix every failure this change introduced. Final run: lint 0 errors (6 pre-existing warnings), format clean, Vitest 145 files / 1438 passed / 2 skipped; `check:tabs`, `check:tab-strip`, `check:app-tabs`, `check:omnibox`, and `check:renderer` all pass.

## Workflow follow-up

- Archive the change with the project's OpenSpec archive flow once review passes, which folds `desktop-tab-strip` into `openspec/specs/` and applies the `desktop-global-navigation` additions.
- Re-open the deferred scope as a follow-up change: pinned tabs, tab groups, drag-to-reorder with a `BrowserTabModel.move` API, background-tab discarding, and hover preview cards.
