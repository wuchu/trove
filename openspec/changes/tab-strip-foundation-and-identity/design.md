# Design

## Context

The tab strip is rendered inside the trusted chrome view (`packages/ui/src/shell/Shell.tsx:999-1066`)
and fed by one broadcast (`EVENTS.tabs`) built from `tabState()`
(`packages/desktop/src/main.ts:720-742`). Two structural facts shape this change:

- `BrowserTabModel.TabRecord` is `{ id, closable }` (`packages/desktop/src/browser/tab-model.ts:1-4`)
  and deliberately models only ordering and closability. Everything observed from a live page lives
  in `TabRuntime` (`packages/desktop/src/main.ts:601-611`).
- Content views stay attached and are hidden with `setVisible(false)`
  (`packages/desktop/src/main.ts:2177-2193`), so a background tab keeps painting, keeps its audio,
  and can still report favicon and title changes. Background tabs are alive by design.

Keyboard handling is split today: `wireShortcuts` (`packages/desktop/src/main.ts:2519-2557`)
intercepts a fixed letter set on every content view, while `Cmd+T`/`Cmd+W` exist only as renderer
listeners (`packages/ui/src/shell/Shell.tsx:604-611`). The application menu additionally binds
`Cmd+W` to `role: 'close'` (`packages/desktop/src/menu.ts:37`). See `proposal.md` — Why for the
resulting defects.

## Goals / Non-Goals

**Goals:**

- Every tab carries enough identity to be recognised without reading its title.
- Tab verbs work identically no matter which view holds keyboard focus.
- The strip's sizing and motion rules are expressed once, in a form change 2 can extend with
  pinned tabs and groups rather than replace.
- No change to persisted formats: `browser-session.json` stays at `version: 2`
  (`packages/desktop/src/browser/session-store.ts:1-5`).

**Non-Goals:**

- No pinned tabs, tab groups, drag-to-reorder, `BrowserTabModel.move`, background-tab discarding,
  memory readouts, or hover preview cards. Those change the model and the attach strategy and are
  deferred.
- No change to per-tab capture semantics, the permission queue, or AI tab tools
  (`packages/desktop/src/agent/tools/tab-tools.ts`).

## Decisions

### D1 — Observed identity fields live in `TabRuntime`, not `TabRecord`

`faviconUrl`, `audible`, `muted`, `secure`, and `pendingUrl` are read from a live `WebContents`, so
they belong beside the view in `TabRuntime` and are copied out by `tabState()`. `TabRecord` keeps
only structural facts.

*Why not the model:* `BrowserTabModel` is a pure, dependency-free structure with direct unit tests.
Routing page-observed state through it would make its ordering rules harder to test for no gain.
The fields that genuinely belong to the model — `pinned`, `group` — arrive in change 2, where the
model can be widened once.

### D2 — Favicons are fetched by the main process and served through a trusted IPC

The tab state carries only an icon URL. The renderer calls a new
`desktop.tabFavicon(url)`; the main process fetches through the shared `persist:web` session,
resizes with `nativeImage` to strip size, caches the resulting data URL in a bounded LRU, and
returns it.

*Why not fetch in the renderer:* the chrome view runs on the trusted `persist:ui` partition with
the app's CSP. Letting it issue arbitrary cross-origin image requests for third-party hosts mixes a
trusted surface with untrusted origins, and `Untrusted content isolation` in
`desktop-browser-shell` exists to prevent exactly that.

*Why not push pixels in the broadcast:* `publishTabs()` fires on title, URL, loading, and capture
changes (`packages/desktop/src/main.ts:758-764`). Embedding icon bytes in every publish would
re-serialize the same images repeatedly.

*Alternative considered:* deriving a colour/letter tile entirely in the renderer from the domain.
It is cheaper but loses real branding, which is the point of the requirement. The renderer tile
remains the fallback path (D3), not the primary one.

### D3 — Placeholder is a renderer-side function of the domain

`faviconUrl` absent, unparseable, or failing to load yields a first-letter tile coloured from a hash
of the host. Implemented as a pure helper so the mapping is deterministic and testable without
Electron.

### D4 — Audio uses Electron's WebContents audio events

Electron 43 exposes `audio-state-changed` on `WebContents` plus `isCurrentlyAudible()`,
`isAudioMuted()`, and `setAudioMuted()`. `wireContentEvents()` (`packages/desktop/src/main.ts:2559`)
gains an `audio-state-changed` listener; a new `IPC.tabSetMuted` calls `setAudioMuted()` on the
target tab regardless of whether it is active.

*Why not poll `isCurrentlyAudible()`:* an interval timer across N tabs is wasteful and visibly late.

### D5 — Sizing is a CSS flex algorithm, not computed widths in TypeScript

`.tab` becomes `flex: 1 1 var(--tab-width-max)` — grow so a lone tab reaches the cap, shrink so many
tabs share the bar — with `max-width: var(--tab-width-max)` and `min-width: var(--tab-min-width)`,
inside the existing `overflow-x: auto` list (`packages/ui/src/styles/shell.css:128-135`). One rule of
CSS then covers "few tabs keep a sane maximum", "many tabs shrink", and "shrink stops at the minimum
and scrolls".

*Corrected during the live pass:* the flex shorthand alone left a lone tab at 96 px. `.tab-list` is
shrink-to-fit (`flex: 0 1 auto`), and Chromium derives its intrinsic contribution from the item's
outer size, not from a definite `flex-basis` — so the container sized itself to the tab's
content-clamped minimum and `flex-grow` never had free space. Adding `width: var(--tab-width-max)`
gives the item a definite outer size: a lone tab now renders at 230 px, while flex shrink still
governs a crowded strip (6 tabs → 184 px each, 21 tabs → 96 px each and scrolling). Verified live in
`check:tab-strip`.

*Why not a `tabWidths(count, containerWidth)` helper:* it needs a `ResizeObserver` on the strip and
inline styles per tab to achieve what flex already does, and inline `width` fights the transition.
Change 2's pinned rule (fixed narrow width, excluded from shrinking) is expressible as an additional
flex rule on a `.tab-pinned` class, so this does not box us in.

### D6 — Motion is enter plus state, not tweened width (corrected during implementation)

Original intent was `transition: flex-basis` so insertion and removal slide neighbours. That does not
work with D5: once `.tab` is `flex: 1 1 var(--tab-width-max)`, the rendered width comes from the
grow/shrink resolution, and flex resolved sizes are not animatable properties. Tweening neighbours
would need the `ResizeObserver` + inline-width pass D5 rejects.

Shipped instead: a `tab-enter` keyframe (opacity + slight rise) on `.tab`, so a created tab fades in,
and `background-color` / `color` transitions for hover and active states. Removal stays instant —
animating it requires deferring unmount, which the strip does not do. The capture-dot pulse joins the
existing `prefers-reduced-motion` block, which also disables the enter animation and both transitions.

### D7 — Tab verbs move to the application menu; the strip keeps only DOM-local keys

Menu items with accelerators are the single owner of `Cmd+T`, `Cmd+Shift+T`, `Cmd+W`,
`Cmd+Shift+W` (close others), `Cmd+1..9`, and `Ctrl+Tab` / `Ctrl+Shift+Tab`. Electron dispatches menu
accelerators before the focused web view sees the key, which satisfies
`desktop-browser-shell`'s "Page has keyboard focus" scenario without duplicating logic in
`wireShortcuts`, and makes the shortcuts discoverable in the native menu the way
`desktop-browser-shell`'s tools-menu requirement already expects.

Consequences that need care:

- `role: 'close'` at `menu.ts:37` is replaced by a labelled close-tab item so `Cmd+W` stops closing
  the window. A distinct close-window action is added so that capability is not lost, and the same
  fix applies to the non-macOS branch where `role: 'quit'` currently sits beside it.
- Menu actions must be destination-aware: while a section view (媒体库, 设置, …) is active, tab
  verbs SHALL be no-ops, because the strip is hidden (`desktop-global-navigation` — Browser chrome
  only on Home). The guard lives in main, which already knows the active destination.
- Left/right arrow traversal stays in the renderer: it depends on DOM focus within `role="tablist"`
  (`Shell.tsx:1001`), which has no menu equivalent. `Cmd+1..9` and `Ctrl+Tab` are removed from the
  renderer listener so each key has exactly one owner.

*Alternative considered:* extending `wireShortcuts`' `before-input-event`. It would fix the focus
bug but duplicates a shortcut list in two places and leaves the native menu unable to show the
shortcuts.

### D8 — The reopen stack is in-memory only

A bounded stack in main records `{ url, title }` for user-owned `http(s)` page tabs at
`closeTab()` time (`packages/desktop/src/main.ts:2969-3019`), reusing the same URL filter as
`pageUrlForSession()` (`main.ts:777-787`). It is not persisted, so it costs no schema change and no
migration, and it naturally disappears at shutdown.

### D9 — The tab context menu is native, opened through IPC

Right-click sends the tab id to main, which pops an Electron `Menu`, matching the existing page
context-menu path (`showPageContextMenu`, `packages/desktop/src/main.ts:2442`). An antd dropdown
would be clipped by the chrome view, which only occupies the title band, rail, and Home toolbar
regions. Handler is gated by the same `isTrusted` check used by the existing tab IPC
(`packages/desktop/src/main.ts:3498-3539`).

### D10 — New IPC surface, one naming family

`IPC.tabSetMuted`, `IPC.tabFavicon`, `IPC.tabDuplicate`, `IPC.tabReopenClosed`,
`IPC.tabContextMenu`, and a positional activate on the existing `IPC.tabActivate` input. All return
the existing `TabActionResult` shape so renderer state updates follow the path already used at
`Shell.tsx:471-520`.

## Risks / Trade-offs

- **[Menu accelerators fire while a section view is focused, closing or creating page tabs behind a
  hidden strip]** → Every tab action checks the active destination and the target tab's owner before
  mutating, and the menu items are disabled rather than silently ignored where the platform renders
  disabled state.
- **[Replacing `role: 'close'` removes the window-close shortcut the native menu relied on]** → Add
  an explicit close-window item, and verify on both macOS and the non-macOS branch before release.
- **[Icon fetching turns into a per-navigation storm of requests and IPC payloads]** → LRU keyed by
  icon URL, resize before caching, only the strip-visible tabs request, and one debounced publish per
  tab rather than one per icon candidate.
- **[`flex-basis` transition is janky with 20 restored tabs]** → Measure with the development profile
  at the session cap (`MAX_PAGES = 20`); if jank persists, keep the flex sizing and drop only the
  transition, which costs motion and not layout.
- **[Audio events may not fire for a hidden view on some platforms]** → Verify against an audio
  fixture through the dev CDP session; if a hidden view goes silent to the event, refresh `audible`
  on activation as a bounded fallback rather than polling.
- **[`Cmd+1..5` reassignment breaks an established habit]** → The shift-key destination form keeps the
  same digit-to-rail-order mapping, the tools menu and native menu list both shortcuts, and the
  change is called out in the proposal as BREAKING.
- **[Two icons per tab (favicon plus audio) make narrow tabs unreadable]** → Identity slots share one
  fixed 16px slot, and the audio indicator replaces the connection marker at minimum width instead of
  adding to it.

## Migration Plan

1. Widen `TabRuntime`, `tabState()`, `BrowserTabState`, preload, and bridge types; no rendering yet.
   Revert-safe: nothing visible changes.
2. Main-process favicon fetch plus `IPC.tabFavicon`, then favicon rendering with the placeholder
   fallback. Rollback is the icon slot alone.
3. Audio listener, `IPC.tabSetMuted`, and the audio control.
4. Flex-based sizing plus the motion pack (CSS only).
5. Menu-owned tab verbs, the `role: 'close'` replacement, and removal of the duplicated renderer
   listeners; then the reopen stack, duplicate, and native context menu.

Each step lands independently and is verified against the development profile before the next, so a
regression in the shortcut layer never strands the visual work.

## Open Questions

- Whether the favicon placeholder tile colour should follow the resolved theme accent or the
  per-domain hash. The hash is implemented now; switching is local to one helper.
- Whether the reopen stack should survive a "restore session" restart once change 2 widens
  `browser-session.json` to `version: 3`.
