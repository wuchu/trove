# Proposal

## Why

The address bar is now a stable editor with suggestions and a pending-permission badge, but it still lacks the trust and control affordances users expect from Chrome: there is no security/site indicator (an `http` page looks identical to `https` when blurred), zoom state is buried in the tools menu, and the field has no right-click edit menu — Electron gives the chrome input no context menu at all, so copy/paste and "paste and go" are missing. Users cannot answer "is this page secure, what has it been allowed to use, why is the text small, and how do I quickly open a pasted link" from the address bar itself.

## What Changes

- Add a leading **site chip** inside the address capsule for page tabs: a secure state (lock) for `https`, an insecure state (warning + 不安全) for `http`. Internal `trove://` tabs show no site chip. Clicking the chip opens a non-modal address-bar popover with the origin, its security state, and the stored permission decisions for that origin — each revocable in place, plus a "重置此站点" action that revokes all decisions for the origin.
- Add a trailing **zoom chip** inside the capsule whenever the active tab's zoom is not 100%: it shows the current percentage and opens a small zoom popover (缩小 / 重置 / 放大) bound to the existing per-tab zoom behavior.
- Add a **native context menu** to the address field: 撤销, 重做, 剪切, 复制, 粘贴, 粘贴并前往, 全选. Right-clicking while the field is blurred first focuses it (which selects the full URL, matching Chrome's copy-the-URL behavior). 粘贴并前往 submits the clipboard text through the same resolution path as Enter, including blocked-scheme errors.
- Both popovers reuse the existing "chrome popover" raise mechanism (the toolbar already raises the chrome view above page content for the tools menu) instead of adding new overlay views; opening either popover ends any address-editing session and closes the suggestion overlay.
- Explicit non-goals: no bookmark/star affordance, no certificate details, no cookie/site-data clearing, and no translate/reader/extensions entries.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `desktop-omnibox`: the address field gains a site security chip, a zoom indicator chip, and a right-click edit menu with paste-and-go, plus a capsule-fit requirement that keeps both chips inside the curved ends.
- `desktop-site-permissions`: a new address-bar site-info surface lists and revokes the active origin's stored decisions in place, with defined precedence against the pending-request bubble.

## Impact

- `packages/ui/src/shell/Shell.tsx` — chip rendering, popover ownership (generalize the single tools-popover binding), context-menu hook, paste-and-go subscription.
- `packages/ui/src/shell/` — small pure helpers for chip view state (`site-chip-state.ts`, `zoom-chip-state.ts`) with tests under `packages/ui/test/`.
- `packages/ui/src/styles/shell.css` — chip layout inside the capsule (leading site chip, trailing zoom chip, warning state), keeping the permission badge inside the curved end.
- `packages/ui/src/i18n` — new labels and accessible names.
- `packages/desktop/src/ipc/contract.ts`, `preload.ts`, `packages/ui/src/bridge/types.ts` — additive `omniboxContextMenu` channel and `omniboxPasteAndGo` event.
- `packages/desktop/src/main.ts` — native menu construction, clipboard read, sender checks, forwarding paste-and-go to the chrome renderer; no new WebContentsView.
- No dependency, storage, or permission-queue-semantics change; stored decisions are read and revoked through existing IPC.
- Sequenced after `stabilize-omnibox-during-load` and `chrome-surface-and-load-progress`, which edit the same address-field regions in `Shell.tsx` and `main.ts`.
