# Design

## Context

See proposal.md for motivation and the delta specs for the behavior contract.

- The Capture panel is a separate trusted `WebContentsView` (`captureView`) docked right of the active page view; its current content is `packages/ui/src/capture/CapturePanel.tsx` with styles in `packages/ui/src/styles/shell.css`. The panel is 280–720px wide and full height.
- Page tabs are `WebContentsView`s. Main already owns the page context menu: `contents.on('context-menu')` → `showPageContextMenu` → `popupPageContextMenu` in `packages/desktop/src/main.ts`. The menu already resolves async items (keychain) before popping.
- One-shot saving is implemented in `packages/desktop/src/capture/one-shot.ts` (`loadCandidateMedia` handles http(s) with referer headers, data:, and blob: through page JavaScript; `saveCandidates` retries, skips non-media, and dedupes via the sink). The agent media tool (`agent/tools/web-contents-media-page.ts`) also reuses `scanPage` and `loadCandidateMedia`, so the backend scan must remain exported.
- `CaptureManager` owns one runner per tab. `SessionStore` keeps counters, a 200-entry event log, and a 20-item `recentItems` list; the snapshot is returned by `captureGetState`. Capture events are emitted with kinds such as `image-saved`, `image-duplicate`, `image-skipped`, `image-failed`, `video-skipped`, `video-gap-skipped`, `video-incomplete`, `video-muxed`, `video-mux-failed`, `capture-error`, plus video pipeline progress kinds.
- App configuration lives in `packages/app/src/types.ts` with normalization next to it. It currently has `videoCaptureMode` (default `re-download`), `videoCaptureModeByHost` (preconfigured douyin domains), and a global `videoAssemblyFillGaps` (default `true`). `CaptureManager` already accepts a per-host mode map and a gap-fill default.
- UI strings come from `packages/i18n`; coverage is enforced by a check.

## Goals / Non-Goals

**Goals:**

- One save path for page resources: right-click → resolve under pointer → one-shot ingest → feed entry.
- A single tab-scoped feed and detail pane that render three outcomes plus a transient processing state.
- Per-domain video mode and gap fill, absent-by-default, applied by the host without per-tab overrides.
- A smaller IPC and preload surface: no panel-only capture channels.

**Non-Goals:**

- Panel geometry, resizing, glass material, or window composition changes.
- A download manager or page-level hover overlay; no in-page floating save button.
- Exhaustive pointer resolution inside iframes, closed shadow roots, or pseudo-elements.
- Changing session counter internals, the bounded event log, or AI status correlation.
- Changing the agent media tool's scan or its outputs.

## Decisions

### Pointer save is resolved in main at context-menu time

On `context-menu`, main runs a resolver in the page's main frame with the click coordinates (`elementFromPoint`) and returns the best source: element media (`img.currentSrc/src`, `video.currentSrc/poster`, `audio`) first, then the nearest ancestor `background-image` URL. The result is `{ url, kind, width?, height?, label? }` and may be `http(s):`, `data:`, or `blob:`. The resolver is a generated script string in a dedicated module (`capture/pointer-media.ts`) so the algorithm is testable in isolation.

- The save menu item joins the existing async menu composition (same pattern as keychain items), labelled 保存到我的库; it is omitted when nothing resolves.
- Saving builds a `MediaCandidate` with the tab's current page URL and calls the existing one-shot pipeline through a new `CaptureManager.savePointerSource(tabId, candidate)` method, so dedupe, retries, and blob/data handling stay in one place.
- If the click lands inside an iframe the main-frame resolver misses it; the menu falls back to Electron's native `srcURL` item when the media type is image/video/audio. Closing that gap (per-frame hit testing) is deliberately deferred.
- Alternatives rejected: native `params.srcURL` only (loses CSS background images, the dominant source on sites like douyin); an injected hover script with a floating button (more page surface, style isolation, and handling for pointer-events) or a hover-outline overlay (extra injection for little gain given the requested right-click flow).

### Activity feed is a tab-scoped reducer, not a view over the event log

A new feed module (`capture/activity-feed.ts`) maps capture events to entries with `status: 'saved' | 'skipped' | 'failed' | 'processing'`, `reason`, media metadata, and source/page URLs. `CaptureManager` owns one bounded feed (50 entries, newest first) per open tab and applies every event from that tab's runner to it; one-shot saves synthesize an equivalent event. The feed lives in the snapshot as `activity`; `recentItems` remains as the saved subset so the existing snapshot contract is untouched.

- Rationale: rebuilding the feed in the UI would depend on a bounded 200-event log that only exists during sessions, and one-shot saves emit no session events. A host-side reducer gives one mapping point, works without a session, and is unit-testable.
- Mapping: `image-saved`, `video-saved`, `video-muxed` → saved; `*-duplicate` → duplicate (shown as its own outcome, distinct from skips); `*-skipped`, `video-gap-skipped`, `video-incomplete` → skipped with reason; `*-failed`, `capture-error` → failed; `video-candidate`, `video-queued`, `video-downloading`, `video-assembling`, `video-muxing` → processing.
- Feed entries are keyed by source URL (with hash when present) so later events update an in-progress entry instead of duplicating it.
- Tab close clears the feed; application restart clears it (same posture as session snapshots).
- Alternative rejected: extending `recentItems` into a status-tagged list (it is defined as saved items and would blur session semantics).

### Panel consumes a status-tagged feed; detail pane replaces the overlay

`CapturePanel.tsx` renders a sticky header whose title is the active page's domain (falling back to 捕获 for internal tabs), one icon toggle, and a scrolling feed that fills the panel; there is no bottom detail pane. The toggle reflects `snapshot.status === 'active'`; a non-page tab disables it. Entries stay on one line: a 22px thumbnail (or kind fallback), kind, size/time, and the source URL (ellipsized), plus one colored status dot (green saved, orange duplicate or skipped, red failed, accent processing) whose accessible label carries the outcome and reason; duplicates reuse the existing file's thumbnail, and skipped images use their source as the thumbnail. A chevron on each row expands a text-only metadata block below it; the panel keeps at most one row expanded by tracking a single `expandedId`, and expanding another row replaces it.

- The overlay, counters, status sentence, scan actions, candidate list, event log, and detail pane are removed with their CSS and i18n keys.
- Alternative rejected: keeping the overlay for saved items (splits attention and duplicates the detail layout).

### Configuration becomes per-domain with off as the default

`AppConfig` replaces `videoCaptureMode` + `videoCaptureModeByHost` + `videoAssemblyFillGaps` with `videoCaptureByHost: Record<string, { mode: 're-download' | 'buffer-only'; fillGaps: boolean }>`. `captureVideos` stays as the global master switch. Normalization lowercases keys, strips scheme/port/path, drops invalid or duplicate domains, and caps the map at 100 entries.

- `CaptureManager` receives the map and resolves mode + gap fill from the page host at session start and per observed response. `VideoMode` already includes `off`; an unconfigured host resolves to `off` and records a `video-disabled` skip.
- A per-tab `setVideoMode`/`setGapFill` API is removed from the manager and IPC.
- Migration at config load: build `videoCaptureByHost` from the legacy map, carrying the legacy global `videoAssemblyFillGaps` into each entry. Entries that exactly match the legacy preconfigured defaults (the three douyin hosts) are dropped only when the legacy map equals the defaults and the global gap-fill value is the default `true`, so an untouched install starts with video off while a user-modified map is preserved. Legacy fields join `LegacySchedulingConfig` and are not persisted again.
- Settings renders a domain table: domain input, mode select, gap-fill switch, remove action, and an add row. Changes save through the existing app-config update path with debounce; the same summary the settings pane already shows for video capture.
- Alternative rejected: keeping a global default mode below per-domain overrides (two layers for a setting that only a few domains need).

### Hover preview is a transient overlay view

Hovering a feed row shows a floating image-only preview left of the capture panel. The panel renderer resolves the image URL (saved file, large thumbnail for videos, or a skipped image's source), probes its intrinsic size off-DOM (1.5s timeout, cached), fits it into 140×100..420×320, and sends `{ url?, error?, width, height, anchorTop }` over IPC.

- Main keeps one transparent `WebContentsView` in the active tab's session, loaded with a self-contained `data:` document containing one `<img>` (CSP limited to image sources) or an inline SVG error icon when the entry has no previewable image. It is inserted below the capture view, positioned at `captureRect.x - width - 10` with the row's top as its anchor, clamped inside the content area, and hidden on pointer leave, feed scroll, row change, tab switch, layout changes, and panel hide. It is destroyed with the window.
- Pointer events never reach the preview because it sits over the page while the pointer is in the panel; hiding on `mouseleave`/`scroll` prevents a stale overlay from blocking the page.
- Alternatives rejected: a CSS popover inside the panel (clipped by the panel's `WebContentsView`, cannot float over the page) and a separate always-on-top window (focus and multi-monitor complexity).

### Retired interfaces

Remove `captureScan`, `captureSaveCandidates`, `capturePreviewCandidate`, `captureSetVideoMode`, and `captureSetGapFill` from `ipc/contract.ts`, `preload.ts`, and `ui/src/bridge/types.ts`, along with `CaptureScanResult` and candidate preview types used only by the panel. Keep `captureStart`, `captureStop`, `captureGetState`, and the panel width channel. `MediaCandidate` and the scan exports stay for the agent tool and the pointer save path.

## Risks / Trade-offs

- [Pointer resolver misses iframes or closed shadow roots] → fall back to the native media item when Electron reports a `srcURL`; accept the gap for exotic embeds and document it.
- [Background URL extraction picks a gradient or the wrong layer] → accept only URLs matching `http(s):`, `data:`, or `blob:`; scan ancestors from the hit element upward and stop at the first match; skip multiple-layer values that contain no URL.
- [Feed entries derived from events may diverge from the file store] → entries are created only from save/skip/fail outcomes and dedupe by source URL; `recentItems` stays the saved subset, and the gallery thumbnail falls back when a file is missing.
- [Right-click save gives no feedback when the panel is closed] → the item is visible in the media library and the feed when the panel opens; no extra toast in this change.
- [Clearing preconfigured douyin domains surprises users who captured video there] → migration preserves any map the user edited; untouched installs need to add the domain in Settings, and the settings copy explains that unconfigured domains capture no video.
- [Removing counter chips hides throughput] → the feed shows every outcome with reasons; session counters remain available to programmatic consumers.
- [One-shot saves before any session need a snapshot] → `captureGetState` synthesizes an idle snapshot from the tab feed when no session exists.

## Migration Plan

- Config normalization migrates legacy video-capture fields in place and writes the new shape on the next save; no VFS or profile changes.
- The feed is ephemeral and resets on restart; no data migration.
- Rollback: restore the previous config normalization and IPC channels from version control; the new fields are ignored by older code and no stored data depends on them.
- Verification: `pnpm test` for capture/feed/config suites; live check of right-click save over an image, a video poster, and a CSS background image; panel feed/detail across tab switches; video off for an unconfigured domain and per-domain mode from Settings.
