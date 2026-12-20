# Proposal

## Why

The Capture panel carries a full scanning workflow, per-tab capture switches, a status sentence, seven counter chips, an event log, and a full-screen preview overlay. Saving one resource still means scanning the page, finding it in a candidate list, and ticking a checkbox. The panel should be a tab-scoped inbox: right-click the resource on the page to save it, then inspect what happened in a feed with a detail pane.

## What Changes

- Remove the panel's scan module: the 抓取本页 / 保存选中 buttons, the scanned candidate list, and candidate thumbnail retrieval.
- Add a native page context-menu item 保存到我的库 for media under the pointer. A coordinate resolver resolves `<img>`, `<video>`, and CSS `background-image` at the click point, so background-image sites keep their capture capability. Saves reuse the existing one-shot pipeline (hash dedupe, data:/blob:/http(s) support) and never create a session.
- Replace the panel header's Start/Stop buttons with a single icon toggle (record dot / stop square); remove the status sentence (捕获中, 已停止, 已中断, 未开始).
- Replace the recent gallery, counters, event log, and preview overlay with a top activity feed and a bottom detail pane. Each feed entry is 成功, 跳过 (with reason such as 重复 or 尺寸太小), or 失败; video pipeline work shows a transient 处理中 state until it settles. Selecting an entry renders its media and metadata in the detail pane.
- Move video mode and gap fill out of the panel into Settings, configured per domain. A domain that is not configured captures no video; gap fill is per domain and off by default. **BREAKING** for users relying on the old global `re-download` default and the preconfigured douyin hosts.
- Retire the panel-only IPC channels: scan, save-candidates, preview-candidate, set-video-mode, and set-gap-fill. The backend page scan stays for the agent media tool.
- Keep session counters and the session event log as internal data; they no longer drive panel UI. One-shot saves appear in the panel feed but do not create a session or change session counters.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-capture-preview`: the panel becomes an activity feed plus detail pane; scan candidate thumbnails and candidate preview retrieval are removed; one-shot saves appear in the feed.
- `desktop-capture-host`: one-shot capture changes from scan-then-select to right-click save of a pointer-resolved resource; host-driven configuration becomes settings-only per domain with video off by default.
- `capture-session`: one-shot saves feed the panel feed while remaining outside session counters; the stopped-session summary is no longer rendered in the panel.
- `video-capture`: video mode and gap fill are per-domain settings; unconfigured domains capture no video.

## Impact

- `packages/ui/src/capture/CapturePanel.tsx` — panel rewrite (icon toggle, feed, detail pane); remove candidate preview plumbing.
- `packages/ui/src/capture/preview.ts` — drop candidate preview reducer; keep media kind/thumbnail URL helpers.
- `packages/ui/src/styles/shell.css` — panel layout, feed rows, detail pane, status chips; drop overlay and counter styles.
- `packages/ui/src/sections/settings/SettingsPage.tsx` — per-domain video editor (domain, mode, gap fill, add/remove) replacing the default-mode select, host textarea, and global gap-fill switch.
- `packages/i18n/src/locales/{en,zh}.ts` — remove capture status/counter/scan keys; add save-to-library, status, detail, and domain editor keys.
- `packages/desktop/src/main.ts` — context-menu resolver and save action; remove retired capture IPC handlers.
- `packages/desktop/src/capture/{capture-manager,session-store,types}.ts` — tab-scoped activity feed with status mapping, snapshot exposure without an active session, per-host mode + gap fill resolution.
- `packages/desktop/src/{preload.ts,ipc/contract.ts}` and `packages/ui/src/bridge/types.ts` — remove retired channels and types.
- `packages/app/src/types.ts` (and config normalization/migration) — replace `videoCaptureModeByHost` + global `videoAssemblyFillGaps` with per-domain `{ mode, fillGaps }`; unconfigured means off; clear legacy preconfigured douyin hosts.
- Tests: `capture-preview.test.tsx` largely rewritten, `capture-panel-tabs.test.tsx` re-anchored, new tests for the resolver script, feed status mapping, and config migration. The agent media tool and layout/glass suites are untouched.
- No VFS schema, storage, or data-profile changes.
