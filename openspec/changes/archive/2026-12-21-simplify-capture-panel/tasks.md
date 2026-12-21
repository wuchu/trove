# Tasks

## 1. Per-domain video configuration

- [x] 1.1 Replace `videoCaptureMode`, `videoCaptureModeByHost`, and `videoAssemblyFillGaps` in `packages/app/src/types.ts` with `videoCaptureByHost: Record<string, { mode: 're-download' | 'buffer-only'; fillGaps: boolean }>`; migrate the legacy fields at load (carry the legacy global gap-fill into each entry, drop the untouched douyin defaults); verify `pnpm vitest run packages/app/test/config.test.ts` covers default, valid, invalid, and migrated shapes
- [x] 1.2 Update `packages/desktop/src/capture/capture-manager.ts` and `capture-runner.ts` to resolve mode and gap fill per observed page host, with an unconfigured host resolving to `off` and recording a video-disabled skip; remove the per-tab `setVideoMode`/`setGapFill` overrides; verify `pnpm vitest run packages/desktop/test/capture-service.test.ts` covers configured, unconfigured, and changed settings
- [x] 1.3 Replace the config wiring at `packages/desktop/src/main.ts:601` with the new per-domain map and confirm session snapshots report the effective mode and gap fill; verify with `pnpm vitest run packages/desktop/test/capture-service.test.ts` and a grep that no caller of the retired setters remains

## 2. Pointer save to library

- [x] 2.1 Add `packages/desktop/src/capture/pointer-media.ts` with the coordinate resolver script builder plus a pure extraction/ranking helper (element media before ancestor `background-image`, only http(s)/data/blob sources); verify `pnpm vitest run packages/desktop/test/pointer-media.test.ts` covers element media, background image, no match, and ranking
- [x] 2.2 Wire the resolver into `showPageContextMenu`/`popupPageContextMenu` in `packages/desktop/src/main.ts`: resolve asynchronously at the click point, show 保存到我的库 in place of the native save-as item, and fall back to `params.srcURL` for media inside iframes; verify live by right-clicking an image, a video poster, and a CSS background image
- [x] 2.3 Add `CaptureManager.savePointerSource(tabId, candidate)` that runs the existing one-shot pipeline and appends the outcome to the tab feed without touching session counters; verify `pnpm vitest run packages/desktop/test/capture-service.test.ts` covers a new save, a duplicate, and no active session

## 3. Tab activity feed

- [x] 3.1 Add `packages/desktop/src/capture/activity-feed.ts` with the event-to-entry reducer (saved, skipped with reason, failed, processing; duplicate folded into skipped; entries keyed by source URL; bounded to 50 newest); verify `pnpm vitest run packages/desktop/test/activity-feed.test.ts` covers every mapping, in-progress updates, and the bound
- [x] 3.2 Integrate the feed into `capture-manager.ts`/`session-store.ts`: one feed per open tab, applied from runner events and one-shot saves, exposed as `activity` in the snapshot, synthesized as an idle snapshot when no session exists, cleared on tab close; keep `recentItems` as the saved subset; verify `pnpm vitest run packages/desktop/test/capture-service.test.ts` covers feed-without-session, tab scope, and tab-close clearing
- [x] 3.3 Add the feed entry types to `packages/desktop/src/capture/types.ts` and confirm the UI bridge re-export reaches `packages/ui/src/bridge/types.ts`; verify with `pnpm vitest run packages/ui/test/capture-panel-tabs.test.tsx` after task 4.1 compiles against the new snapshot

## 4. Capture panel rewrite

- [x] 4.1 Rewrite `packages/ui/src/capture/CapturePanel.tsx`: one icon toggle reflecting session activity, a scrolling status-tagged feed, and an in-panel detail area for the selected entry; drop the scan actions, candidate list, counters, status sentence, event log, and overlay; keep the resizer, glass subscription, tab tracking, and per-tab selection reset; verify `pnpm vitest run packages/ui/test/capture-panel-tabs.test.tsx`
- [x] 4.2 Update `packages/ui/src/styles/shell.css`: feed rows, status chips, detail pane, toggle button; delete the overlay, counter, scan, and legacy gallery styles; verify the panel renders at 280px, default, and 720px widths in the running app
- [x] 4.3 Update `packages/i18n/src/locales/en.ts` and `zh.ts`: remove status/counter/scan keys and add save-to-library, outcome, detail-field, and domain-editor keys; verify `pnpm vitest run packages/i18n/test/translate.test.ts` and the locale coverage check
- [x] 4.4 Rewrite `packages/ui/test/capture-preview.test.tsx` for feed rendering, status chips, selection, and the detail pane, and remove candidate-preview cases from `packages/desktop/test/capture-preview.test.ts`; verify `pnpm vitest run packages/ui/test/capture-preview.test.tsx packages/desktop/test/capture-preview.test.ts`

## 5. Settings domain editor

- [x] 5.1 Replace the default-mode select, host textarea, and global gap-fill switch in `packages/ui/src/sections/settings/SettingsPage.tsx` with a domain table (domain input, mode select, gap-fill switch, remove) and an add row that saves through the existing app-config update path; verify `pnpm vitest run packages/ui/test/settings-tabs.test.tsx` covers add, edit, remove, and invalid/duplicate domain handling

## 6. Retire panel-only interfaces

- [x] 6.1 Remove `captureScan`, `captureSaveCandidates`, `capturePreviewCandidate`, `captureSetVideoMode`, and `captureSetGapFill` from `packages/desktop/src/ipc/contract.ts`, `preload.ts`, and `packages/ui/src/bridge/types.ts`, plus candidate preview types and helpers used only by the panel; keep `captureStart`, `captureStop`, `captureGetState`, and the panel width channel; verify no references remain with a repository search and `pnpm test`
- [x] 6.2 Confirm the agent media tool still imports and exercises `scanPage`/`loadCandidateMedia` unchanged; verify `pnpm vitest run packages/desktop/test/browser-tools.test.ts` (or the suite covering `web-contents-media-page`)

## 7. Integration verification

- [x] 7.1 Run the full suites and checks: `pnpm test`, `pnpm lint`, `pnpm format:check`
- [x] 7.2 Live pass in `pnpm dev`: save from an image, video poster, and background image; watch feed statuses including a processing video; inspect a skipped and a failed entry in the detail pane; switch tabs and confirm feed scope; confirm an unconfigured domain captures no video and a configured domain uses its mode and gap fill; restart and confirm settings persist

## Workflow follow-up

- Archive the change after review, syncing the delta specs into `openspec/specs/`.

## 8. Hover image preview

- [x] 8.1 Add the hover preview IPC contract (channels, sanitizer, preload/bridge) and the self-contained preview document builder; verify `pnpm vitest run packages/desktop/test/hover-preview.test.ts packages/desktop/test/ipc-contract.test.ts`
- [x] 8.2 Manage one transparent overlay view in main using the active tab's session: position left of the capture rect with clamping, hide on pointer leave, feed scroll, tab change, layout changes, and panel hide, and destroy it with the window; verify via a live pass
- [x] 8.3 Replace the panel detail pane with hover requests: image URL resolution, intrinsic-size probing, 140×100–420×320 fitting, error fallback; verify `pnpm vitest run packages/ui/test/hover-preview.test.ts packages/ui/test/capture-panel-tabs.test.tsx packages/ui/test/capture-preview.test.tsx`
- [x] 8.4 Live check in `pnpm dev`: hover an image row and confirm the floating preview left of the panel, move away to dismiss, and confirm a failed entry shows the error icon

## 9. Compact rows and metadata expansion

- [x] 9.1 Make feed rows single-line and denser: 22px thumbnails, kind/size/source inline with ellipsis, compact status dot; verify `pnpm vitest run packages/ui/test/capture-preview.test.tsx`
- [x] 9.2 Add a per-row expand control with a text-only metadata block and a single `expandedId` so at most one row is expanded; verify `pnpm vitest run packages/ui/test/capture-panel-tabs.test.tsx`
- [x] 9.3 Live check in `pnpm dev`: confirm one-line rows, expand/collapse, and mutual exclusion across rows
