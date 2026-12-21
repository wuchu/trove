import type { WebContents } from 'electron';

/**
 * In-page immersive viewer for portrait media (OpenSpec change
 * portrait-rotate-immersive-viewer). Replaces the per-host auto-rotation
 * controller: the script is installed into every browsed page and stays
 * dormant until the user hovers a portrait <video>/<img>, at which point a
 * rotate entry button appears on the media. Clicking it enters an immersive
 * session — the element rotates 90° and fills the content viewport over a
 * theme-following solid backdrop (nativeTheme keeps the page's
 * prefers-color-scheme in sync with the app theme); Escape or the top-hover ✕
 * exits and restores everything.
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
  '<path d="M21 12a9 9 0 1 1-9-9c2.523 0 4.874 1 6.622 2.582L21 8.952"/>' +
  '<path d="M21 3v5h-5"/></svg>';

const ICON_CLOSE =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round">' +
  '<path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';

// no-drag is mandatory: sites adapted to their own Electron shells (Douyin's
// __isFullPlayer header) stamp -webkit-app-region:drag across the viewport top,
// and Chromium turns mousedown on those pixels into a native window drag
// before any JS—regardless of z-index—sees the event. Only an explicit
// no-drag carves our overlays out of that region.
const NO_DRAG = '-webkit-app-region:no-drag !important;';

const ENTRY_CSS =
  'position:fixed !important;z-index:2147483646 !important;width:36px;height:36px;' +
  'border-radius:50% !important;background:rgba(20,20,23,0.78) !important;' +
  'border:1px solid rgba(255,255,255,0.28) !important;color:#fff !important;' +
  'display:flex !important;align-items:center;justify-content:center;cursor:pointer;' +
  'box-shadow:0 4px 14px rgba(0,0,0,0.4);' +
  NO_DRAG;

const CLOSE_CSS =
  'position:fixed !important;top:14px !important;left:50% !important;' +
  'transform:translateX(-50%);z-index:2147483647 !important;width:40px;height:40px;' +
  'border-radius:50% !important;background:rgba(20,20,23,0.82) !important;' +
  'border:1px solid rgba(255,255,255,0.28) !important;color:#fff !important;' +
  'display:flex !important;align-items:center;justify-content:center;cursor:pointer;' +
  'opacity:0;pointer-events:none;transition:opacity 0.15s;' +
  NO_DRAG;

const BACKDROP_CSS =
  'position:fixed !important;inset:0 !important;' + 'z-index:2147483645 !important;';

// Matches the desktop palettes' BgBase so the viewer reads as part of the app.
const BACKDROP_DARK = '#1F1F1F';
const BACKDROP_LIGHT = '#EFEFEE';

/** Build the evaluate expression that installs or refreshes the viewer. */
export function buildPortraitViewerScript(labels: PortraitViewerLabels): string {
  const entry = JSON.stringify(labels.entry);
  const exit = JSON.stringify(labels.exit);
  const iconRotate = JSON.stringify(ICON_ROTATE);
  const iconClose = JSON.stringify(ICON_CLOSE);
  const entryCss = JSON.stringify(ENTRY_CSS);
  const closeCss = JSON.stringify(CLOSE_CSS);
  const backdropCss = JSON.stringify(BACKDROP_CSS);
  const darkColor = JSON.stringify(BACKDROP_DARK);
  const lightColor = JSON.stringify(BACKDROP_LIGHT);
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
    themeHandler: null,
    home: null,
  };
  const darkScheme = matchMedia('(prefers-color-scheme: dark)');
  const backdropColor = () => (darkScheme.matches ? ${darkColor} : ${lightColor});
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
    // Cover the content viewport after rotation: the on-screen box spans both
    // axes, overflowing (cropped) edges instead of leaving letterbox bars.
    const screenW = Math.max(innerWidth, Math.round(innerHeight / ratio));
    return { boxW: Math.round(screenW * ratio), boxH: screenW };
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
  // A transformed ancestor hijacks the fixed-position containing block and a
  // positioned/z-indexed ancestor clamps painting order (Douyin's swiper track
  // does both), so the media is re-parented under body for the session. The
  // site's own controls end up under the backdrop — intended, the spec hides
  // site UI during immersive view.
  const detachToBody = (el) => {
    const home = { parent: el.parentElement, next: el.nextSibling };
    document.body.appendChild(el);
    return home;
  };
  const rehome = (el, home) => {
    if (home.parent && home.parent.isConnected && home.parent.insertBefore) {
      const ref = home.next && home.next.parentNode === home.parent ? home.next : null;
      home.parent.insertBefore(el, ref);
    } else if (el.parentNode) {
      // Original container was virtualized away: drop the element entirely so
      // its audio cannot ghost-play detached from the feed.
      el.parentNode.removeChild(el);
    }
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
    // Media top edge, horizontally centered with a slight right bias (mirrors
    // the ✕), clamped into the viewport so it stays reachable when the media
    // box overflows or scrolls off-screen.
    const x = r.left ?? r.x ?? 0;
    const y = r.top ?? r.y ?? 0;
    const cx = x + (r.width ?? 0) / 2 + 24;
    const left = Math.min(Math.max(cx - 18, 8), innerWidth - 44);
    const top = Math.min(Math.max(y + 12, 8), innerHeight - 44);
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
      document.body.appendChild(s.entryBtn);
      positionEntry();
    }
  };
  const exit = () => {
    if (s.node) {
      if (s.backup && s.backup.cssText === null) s.node.removeAttribute('style');
      else if (s.backup) s.node.setAttribute('style', s.backup.cssText);
      if (s.home) rehome(s.node, s.home);
    }
    s.home = null;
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
    if (s.themeHandler) {
      darkScheme.removeEventListener('change', s.themeHandler);
      s.themeHandler = null;
    }
    hideEntry();
  };
  const enter = (el) => {
    if (!el || !el.isConnected || document.fullscreenElement) return;
    exit();
    s.node = el;
    s.backup = { cssText: el.getAttribute('style') };
    s.home = detachToBody(el);
    s.backdrop = document.createElement('div');
    s.backdrop.setAttribute('data-trove-portrait', 'backdrop');
    s.backdrop.setAttribute('style', ${backdropCss});
    // CSSOM assignment: injected page <style> would fall to site CSP, and the
    // change listener keeps the backdrop themed when the app theme flips.
    s.backdrop.style.background = backdropColor();
    s.themeHandler = () => {
      if (s.backdrop) s.backdrop.style.background = backdropColor();
    };
    darkScheme.addEventListener('change', s.themeHandler);
    document.body.appendChild(s.backdrop);
    s.closeBtn = document.createElement('div');
    s.closeBtn.setAttribute('data-trove-portrait', 'close');
    s.closeBtn.setAttribute('style', ${closeCss});
    s.closeBtn.title = labels.exit;
    s.closeBtn.innerHTML = ${iconClose};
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
      if (!s.node.isConnected || (s.home && s.home.parent && !s.home.parent.isConnected)) {
        exit();
        return;
      }
      const near = e.clientY !== undefined && e.clientY < TOP_ZONE;
      s.closeBtn.style.opacity = near ? '1' : '0';
      s.closeBtn.style.setProperty('pointer-events', near ? 'auto' : 'none', 'important');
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
  // Buttons live in the page, so clicks route through site handlers first.
  // A window-capture listener beats the usual document-capture interceptors,
  // and the overlays' no-drag region declaration keeps Chromium's native
  // window-drag from eating mousedown on sites that paint app-region:drag
  // across the viewport top (see fix-portrait-immersive-controls/diagnostics).
  window.addEventListener(
    'click',
    (e) => {
      const t = e.target;
      if (s.closeBtn && s.closeBtn.contains(t)) {
        if (e.stopPropagation) e.stopPropagation();
        exit();
      } else if (s.entryBtn && s.entryBtn.contains(t) && s.hovered) {
        if (e.stopPropagation) e.stopPropagation();
        enter(s.hovered);
      }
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
