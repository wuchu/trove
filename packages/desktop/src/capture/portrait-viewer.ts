import type { WebContents } from 'electron';

/**
 * In-page immersive viewer for portrait media (OpenSpec change
 * portrait-rotate-immersive-viewer). Replaces the per-host auto-rotation
 * controller: the script is installed into every browsed page and stays
 * dormant until the user hovers a portrait <video>/<img>, at which point a
 * rotate entry button appears on the media. Clicking it enters an immersive
 * session — the element rotates 90° and fills the content viewport over a
 * black backdrop; Escape or the top-hover ✕ exits and restores everything.
 * The script is idempotent: re-evaluating only refreshes button labels.
 */

const SENTINEL = '__trovePortraitViewer';

export interface PortraitViewerLabels {
  entry: string;
  exit: string;
}

const ICON_ROTATE =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M21 8a9 9 0 1 0 2 6"/>' +
  '<path d="M21 3v5h-5"/></svg>';

const ICON_CLOSE =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round">' +
  '<path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';

const ENTRY_CSS =
  'position:fixed !important;z-index:2147483646 !important;width:36px;height:36px;' +
  'border-radius:50% !important;background:rgba(20,20,23,0.78) !important;' +
  'border:1px solid rgba(255,255,255,0.28) !important;color:#fff !important;' +
  'display:flex !important;align-items:center;justify-content:center;cursor:pointer;' +
  'box-shadow:0 4px 14px rgba(0,0,0,0.4);';

const CLOSE_CSS =
  'position:fixed !important;top:14px !important;left:50% !important;' +
  'transform:translateX(-50%);z-index:2147483647 !important;width:40px;height:40px;' +
  'border-radius:50% !important;background:rgba(20,20,23,0.82) !important;' +
  'border:1px solid rgba(255,255,255,0.28) !important;color:#fff !important;' +
  'display:flex !important;align-items:center;justify-content:center;cursor:pointer;' +
  'opacity:0;pointer-events:none;transition:opacity 0.15s;';

const BACKDROP_CSS =
  'position:fixed !important;inset:0 !important;background:#000 !important;' +
  'z-index:2147483645 !important;';

/** Build the evaluate expression that installs or refreshes the viewer. */
export function buildPortraitViewerScript(labels: PortraitViewerLabels): string {
  const entry = JSON.stringify(labels.entry);
  const exit = JSON.stringify(labels.exit);
  const iconRotate = JSON.stringify(ICON_ROTATE);
  const iconClose = JSON.stringify(ICON_CLOSE);
  const entryCss = JSON.stringify(ENTRY_CSS);
  const closeCss = JSON.stringify(CLOSE_CSS);
  const backdropCss = JSON.stringify(BACKDROP_CSS);
  return `(() => {
  if (window.${SENTINEL}) {
    window.${SENTINEL}.setLabels(${entry}, ${exit});
    return;
  }
  const labels = { entry: ${entry}, exit: ${exit} };
  const MIN_BOX_W = 240;
  const MIN_BOX_H = 320;
  const TOP_ZONE = 96;
  const s = {
    node: null,
    backup: null,
    observer: null,
    backdrop: null,
    closeBtn: null,
    entryBtn: null,
    hovered: null,
    keyHandler: null,
    moveHandler: null,
    resizeHandler: null,
  };
  const intrinsic = (el) =>
    el.tagName === 'VIDEO'
      ? [el.videoWidth, el.videoHeight]
      : [el.naturalWidth, el.naturalHeight];
  const isEligible = (el) => {
    const tag = el && el.tagName;
    if (tag !== 'VIDEO' && tag !== 'IMG') return false;
    const dims = intrinsic(el);
    if (!dims[0] || !dims[1]) return false;
    const portrait = tag === 'VIDEO' ? dims[0] / dims[1] < 0.8 : dims[1] > dims[0];
    if (!portrait) return false;
    const r = el.getBoundingClientRect();
    return r.width >= MIN_BOX_W && r.height >= MIN_BOX_H;
  };
  const geometry = (el) => {
    const dims = intrinsic(el);
    const ratio = dims[0] / dims[1];
    const footprintW = Math.min(innerWidth, innerHeight / ratio);
    const footprintH = footprintW * ratio;
    return { boxW: Math.round(footprintH), boxH: Math.round(footprintW) };
  };
  const declaration = (el) => {
    const g = geometry(el);
    return (
      'position:fixed !important;left:50% !important;top:50% !important;' +
      'width:' + g.boxW + 'px !important;height:' + g.boxH + 'px !important;margin:0 !important;' +
      'transform-origin:center center !important;' +
      'transform:translate(-50%,-50%) rotate(90deg) !important;' +
      'object-fit:contain !important;' +
      'z-index:2147483646 !important;'
    );
  };
  const reposition = () => {
    if (!s.node) return;
    if (!s.node.isConnected) {
      exit();
      return;
    }
    const base = s.backup && s.backup.cssText
      ? s.backup.cssText.replace(/;?\\s*$/, '') + ';'
      : '';
    const next = base + declaration(s.node);
    if (s.node.getAttribute('style') !== next) s.node.setAttribute('style', next);
  };
  const mediaFrom = (target) => {
    let n = target;
    for (let i = 0; n && i < 4; i++, n = n.parentElement) {
      if (n.tagName === 'VIDEO' || n.tagName === 'IMG') return n;
    }
    return null;
  };
  // Players (e.g. xgplayer) cover the video with click overlays, so the
  // pointerover target is often a sibling div. Hit-test the whole stack.
  const mediaAt = (e) => {
    const direct = mediaFrom(e.target);
    if (direct) return direct;
    if (e.clientX === undefined || !document.elementsFromPoint) return null;
    const hits = document.elementsFromPoint(e.clientX, e.clientY) || [];
    for (const h of hits) {
      if (h.tagName === 'VIDEO' || h.tagName === 'IMG') return h;
    }
    return null;
  };
  const hideEntry = () => {
    s.hovered = null;
    if (s.entryBtn && s.entryBtn.parentNode) s.entryBtn.parentNode.removeChild(s.entryBtn);
    s.entryBtn = null;
  };
  const positionEntry = () => {
    if (!s.entryBtn || !s.hovered) return;
    const r = s.hovered.getBoundingClientRect();
    // Clamp to the visible viewport: feed players often extend the media box
    // past the window, and an off-screen button is unclickable.
    const right = Math.min(r.right, innerWidth);
    const bottom = Math.min(r.bottom, innerHeight);
    const left = Math.max(8, right - 48);
    const top = Math.max(8, bottom - 48);
    s.entryBtn.style.left = Math.round(left) + 'px';
    s.entryBtn.style.top = Math.round(top) + 'px';
  };
  const showEntry = (el) => {
    if (s.node) return;
    if (s.hovered !== el) {
      hideEntry();
      s.hovered = el;
      s.entryBtn = document.createElement('div');
      s.entryBtn.setAttribute('data-trove-portrait', 'entry');
      s.entryBtn.setAttribute('style', ${entryCss});
      s.entryBtn.title = labels.entry;
      s.entryBtn.innerHTML = ${iconRotate};
      s.entryBtn.addEventListener('click', () => enter(el));
      document.body.appendChild(s.entryBtn);
      positionEntry();
    }
  };
  const exit = () => {
    if (s.node) {
      if (s.backup && s.backup.cssText === null) s.node.removeAttribute('style');
      else if (s.backup) s.node.setAttribute('style', s.backup.cssText);
    }
    if (s.observer) {
      s.observer.disconnect();
      s.observer = null;
    }
    for (const n of [s.backdrop, s.closeBtn]) {
      if (n && n.parentNode) n.parentNode.removeChild(n);
    }
    s.node = null;
    s.backup = null;
    s.backdrop = null;
    s.closeBtn = null;
    if (s.keyHandler) {
      document.removeEventListener('keydown', s.keyHandler, true);
      s.keyHandler = null;
    }
    if (s.moveHandler) {
      document.removeEventListener('pointermove', s.moveHandler, true);
      s.moveHandler = null;
    }
    if (s.resizeHandler) {
      window.removeEventListener('resize', s.resizeHandler);
      s.resizeHandler = null;
    }
    hideEntry();
  };
  const enter = (el) => {
    if (!el || !el.isConnected || document.fullscreenElement) return;
    exit();
    s.node = el;
    s.backup = { cssText: el.getAttribute('style') };
    s.backdrop = document.createElement('div');
    s.backdrop.setAttribute('data-trove-portrait', 'backdrop');
    s.backdrop.setAttribute('style', ${backdropCss});
    document.body.appendChild(s.backdrop);
    s.closeBtn = document.createElement('div');
    s.closeBtn.setAttribute('data-trove-portrait', 'close');
    s.closeBtn.setAttribute('style', ${closeCss});
    s.closeBtn.title = labels.exit;
    s.closeBtn.innerHTML = ${iconClose};
    s.closeBtn.addEventListener('click', exit);
    document.body.appendChild(s.closeBtn);
    s.observer = new MutationObserver(reposition);
    s.observer.observe(el, { attributes: true, attributeFilter: ['style'] });
    reposition();
    s.keyHandler = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      exit();
    };
    document.addEventListener('keydown', s.keyHandler, true);
    s.moveHandler = (e) => {
      if (!s.node) return;
      if (!s.node.isConnected) {
        exit();
        return;
      }
      const near = e.clientY !== undefined && e.clientY < TOP_ZONE;
      s.closeBtn.style.opacity = near ? '1' : '0';
      s.closeBtn.style.pointerEvents = near ? 'auto' : 'none';
    };
    document.addEventListener('pointermove', s.moveHandler, true);
    s.resizeHandler = reposition;
    window.addEventListener('resize', s.resizeHandler);
  };
  const overEntryBtn = (target) =>
    Boolean(s.entryBtn && target && s.entryBtn.contains(target));
  document.addEventListener(
    'pointerover',
    (e) => {
      const media = mediaAt(e);
      if (media && isEligible(media) && !document.fullscreenElement) showEntry(media);
      else if (!overEntryBtn(e.target)) hideEntry();
    },
    true
  );
  document.addEventListener(
    'pointerout',
    (e) => {
      const media = mediaFrom(e.target);
      if (!media) return;
      const to = mediaFrom(e.relatedTarget);
      if (to !== media && !overEntryBtn(e.relatedTarget) && e.relatedTarget !== media) {
        hideEntry();
      }
    },
    true
  );
  document.addEventListener(
    'pointermove',
    () => {
      if (s.entryBtn && s.hovered) positionEntry();
    },
    true
  );
  window.${SENTINEL} = {
    enter,
    exit,
    isEligible,
    isImmersive: () => Boolean(s.node),
    hasEntry: () => Boolean(s.entryBtn),
    setLabels(entryLabel, exitLabel) {
      labels.entry = entryLabel;
      labels.exit = exitLabel;
      if (s.entryBtn) s.entryBtn.title = entryLabel;
      if (s.closeBtn) s.closeBtn.title = exitLabel;
    },
  };
})();`;
}

/** Install (or refresh labels of) the viewer in a browsing webContents. */
export function installPortraitViewer(contents: WebContents, labels: PortraitViewerLabels): void {
  if (contents.isDestroyed()) return;
  contents.executeJavaScript(buildPortraitViewerScript(labels)).catch((error) => {
    console.warn('[portrait-viewer] install failed:', error);
  });
}
