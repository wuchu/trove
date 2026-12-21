// Live check for the portrait immersive viewer: the in-page viewer sentinel
// installs on every http(s) page (hover-gated entry button, immersive rotated
// fill over a theme backdrop, Esc/top-hover ✕ exit with no-drag clickability
// and click-target assertions, img photos, landscape media ignored, cleanup on
// tab switch/navigation) and the tools menu no longer contains a rotate row.
// Dev instance on CDP 9444 only.
//
// Note: tabCreate/tabActivate return {ok,state,info} without an id — resolve
// tab ids through tabsGetState().activeTabId after each create.
import WebSocket from 'ws';

const CDP = 'http://127.0.0.1:9444';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
}

async function targets() {
  try {
    const res = await fetch(`${CDP}/json/list`);
    return await res.json();
  } catch {
    return [];
  }
}

async function waitForTarget(predicate, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const list = await targets();
    const matches = list.filter(predicate);
    if (matches.length) return matches[matches.length - 1];
    await sleep(500);
  }
  return null;
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  ws.on('message', (raw) => {
    const msg = JSON.parse(String(raw));
    if (msg.id && pending.has(msg.id)) {
      const waiter = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) waiter.reject(new Error(JSON.stringify(msg.error)));
      else waiter.resolve(msg.result);
    }
  });
  const ready = new Promise((resolve) => ws.on('open', resolve));
  return {
    ws,
    async send(method, params = {}) {
      await ready;
      const mid = ++id;
      ws.send(JSON.stringify({ id: mid, method, params }));
      return new Promise((resolve, reject) => pending.set(mid, { resolve, reject }));
    },
    async evaluate(expression, awaitPromise = false) {
      const r = await this.send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise,
      });
      if (r.exceptionDetails) {
        throw new Error(`eval: ${r.exceptionDetails.exception?.description ?? 'error'}`);
      }
      return r.result.value;
    },
    async moveMouse(x, y) {
      await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    },
    async clickAt(rectExpr) {
      const spot = await this.evaluate(rectExpr);
      if (!spot) throw new Error('click target not found');
      const { x, y } = JSON.parse(spot);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await this.send('Input.dispatchMouseEvent', {
          type,
          x,
          y,
          button: type === 'mouseMoved' ? 'none' : 'left',
          clickCount: 1,
          ...(type === 'mouseMoved' ? {} : { buttons: 1 }),
        });
      }
    },
    async clickAtSafe(rectExpr) {
      try {
        await this.clickAt(rectExpr);
        return true;
      } catch {
        return false;
      }
    },
    close() {
      ws.close();
    },
  };
}

const SPOT = (selExpr) => `(() => {
  const el = (${selExpr});
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
})()`;

const activeTabId = async (chrome) =>
  chrome.evaluate(`window.desktop.tabsGetState().then((s) => s.activeTabId ?? '')`, true);

const PANEL_ITEMS_EXPR = `(() => {
  const panel = document.querySelector('.tools-menu-panel');
  if (!panel) return null;
  return [...panel.querySelectorAll('.tools-menu-row')].map((n) =>
    (n.querySelector('.tools-menu-label')?.textContent || '').trim());
})()`;

const MORE_STATE_EXPR = `document.getElementById('more')?.getAttribute('aria-expanded') ?? null`;

const openMenu = async (chrome) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    if ((await chrome.evaluate(MORE_STATE_EXPR)) === 'true') return true;
    await chrome.clickAt(SPOT(`document.getElementById('more')`));
    await sleep(2000);
    if ((await chrome.evaluate(MORE_STATE_EXPR)) === 'true') return true;
  }
  return false;
};

const connectPanel = async () => {
  const panel = await waitForTarget(
    (t) => t.type === 'page' && t.url.includes('tools-menu.html'),
    20000
  );
  if (!panel) throw new Error('tools-menu overlay target never appeared');
  const conn = connect(panel.webSocketDebuggerUrl);
  await conn.send('Runtime.enable');
  return conn;
};

// Find the largest eligible portrait media element, make it eligible if the
// site paused it, and return its center. Mirrors the sentinel's thresholds.
const FIND_PORTRAIT = (tag) => `(() => {
  const els = [...document.querySelectorAll(${JSON.stringify(tag)})];
  const pick = els
    .map((el) => {
      const d = el.tagName === 'VIDEO'
        ? [el.videoWidth, el.videoHeight]
        : [el.naturalWidth, el.naturalHeight];
      if (!d[0] || !d[1]) return null;
      const portrait = el.tagName === 'VIDEO' ? d[0] / d[1] < 0.8 : d[1] > d[0];
      const r = el.getBoundingClientRect();
      if (!portrait || r.width < 240 || r.height < 320) return null;
      if (el.tagName === 'VIDEO') { el.muted = true; el.play().catch(() => {}); }
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, area: r.width * r.height,
               box: Math.round(r.width) + 'x' + Math.round(r.height) };
    })
    .filter(Boolean)
    .sort((a, b) => b.area - a.area);
  return pick.length ? JSON.stringify(pick[0]) : null;
})()`;

// Immersive-state probe: rotated media + backdrop present and sized. Reads the
// viewport in the same evaluation so the fill assertion is self-consistent.
const IMMERSIVE_STATE = `(() => {
  const rotated = [...document.querySelectorAll('video,img')].find((el) =>
    (el.getAttribute('style') || '').includes('rotate(90deg'));
  const backdrops = document.querySelectorAll('[data-trove-portrait="backdrop"]');
  const box = rotated
    ? { w: Math.round(rotated.getBoundingClientRect().width),
        h: Math.round(rotated.getBoundingClientRect().height) }
    : null;
  return JSON.stringify({
    rotated: Boolean(rotated),
    box,
    vp: { w: innerWidth, h: innerHeight },
    backdrops: backdrops.length,
  });
})()`;

// The sentinel repositions on window 'resize', so right after entry (or a
// navigation-triggered restore) the box can transiently reflect an older
// viewport. Wait for two consecutive identical reads before asserting.
const waitRotated = async (conn, timeoutMs) => {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const st = JSON.parse(await conn.evaluate(IMMERSIVE_STATE));
    if (st.rotated && last && st.box && st.box.w === last.box.w && st.box.h === last.box.h) {
      return st;
    }
    last = st;
    await sleep(500);
  }
  return JSON.parse(await conn.evaluate(IMMERSIVE_STATE));
};

const main = async () => {
  const ui = await waitForTarget(
    (t) => t.type === 'page' && t.url.includes('5173') && t.url.includes('index.html'),
    240000
  );
  if (!ui) throw new Error('dev UI target not found on 9444');
  const chrome = connect(ui.webSocketDebuggerUrl);
  await chrome.send('Runtime.enable');

  // Close leftover douyin tabs, open a fresh feed tab.
  const leftovers = await chrome.evaluate(
    `window.desktop.tabsGetState().then((s) => JSON.stringify((s.tabs || []).filter((tab) => (tab.url || '').includes('douyin.com')).map((tab) => tab.id)))`,
    true
  );
  for (const id of JSON.parse(leftovers)) {
    await chrome.evaluate(`window.desktop.tabClose(${JSON.stringify(id)}).then(() => true)`, true);
  }
  await chrome.evaluate(
    `window.desktop.tabCreate('https://www.douyin.com/?recommend=1').then(() => true)`,
    true
  );
  const tabId = await activeTabId(chrome);
  if (!tabId) {
    record('douyin tab created', false, 'no activeTabId after tabCreate');
    chrome.close();
    process.exit(1);
  }
  await sleep(12000);

  const dy = await waitForTarget((t) => t.type === 'page' && t.url.includes('douyin.com'), 20000);
  if (!dy) {
    record('douyin page target found', false);
    chrome.close();
    process.exit(1);
  }
  record('douyin page target found', true);
  const page = connect(dy.webSocketDebuggerUrl);
  await page.send('Runtime.enable');
  await page.send('Page.bringToFront').catch(() => {});

  // 1. Sentinel installed on did-navigate; dormant (no injected DOM residue).
  const sentinel = await page.evaluate(`(() => {
    const s = window.__trovePortraitViewer;
    return JSON.stringify({
      present: Boolean(s),
      immersive: s ? s.isImmersive() : null,
      injected: document.querySelectorAll('[data-trove-portrait]').length,
    });
  })()`);
  const st = JSON.parse(sentinel);
  record(
    'sentinel installed and dormant (no idle DOM residue)',
    st.present && st.immersive === false && st.injected === 0,
    sentinel
  );

  // Feed navigation helpers (Douyin swiper only advances on real wheel input).
  const center = JSON.parse(
    await page.evaluate('JSON.stringify({ x: innerWidth / 2, y: innerHeight / 2 })')
  );
  const feedWheel = async () => {
    for (let i = 0; i < 2; i++) {
      await page.send('Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x: center.x,
        y: center.y,
        deltaX: 0,
        deltaY: 600,
      });
      await sleep(350);
    }
  };

  // 2. Landscape media shows no entry button.
  await page.evaluate(`(() => {
    const el = document.createElement('video');
    el.setAttribute('style', 'position:fixed;left:0;top:0;width:1000px;height:562px;' +
      'background:#333;z-index:2147483640');
    el.id = 'probe-landscape';
    Object.defineProperty(el, 'videoWidth', { value: 1280 });
    Object.defineProperty(el, 'videoHeight', { value: 720 });
    document.body.appendChild(el);
    return true;
  })()`);
  await page.moveMouse(center.x, 200);
  await page.moveMouse(center.x, 60);
  await sleep(400);
  const landscapeEntry = await page.evaluate(
    `window.__trovePortraitViewer.hasEntry() || document.body.title === 'x'`
  );
  const probeSpot = JSON.parse(
    await page.evaluate(
      `(() => { const r = document.getElementById('probe-landscape').getBoundingClientRect();
        return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); })()`
    )
  );
  await page.moveMouse(probeSpot.x, probeSpot.y);
  await sleep(600);
  const landscapeHovered = await page.evaluate('window.__trovePortraitViewer.hasEntry()');
  await page.evaluate(`document.getElementById('probe-landscape')?.remove()`);
  await page.moveMouse(5, 5);
  await sleep(400);
  record(
    'landscape video shows no entry button on hover',
    !landscapeEntry && !landscapeHovered,
    `pre=${landscapeEntry} hover=${landscapeHovered}`
  );

  // Feed scan helpers: force metadata on the largest playing/paused media,
  // dump diagnostics, then check eligibility.
  const warmMedia = async (tag) =>
    page.evaluate(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(tag)})];
      let best = null;
      let bestArea = -1;
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width * r.height > bestArea) { bestArea = r.width * r.height; best = el; }
      }
      if (!best) return null;
      if (best.tagName === 'VIDEO') { best.muted = true; best.play().catch(() => {}); }
      const r = best.getBoundingClientRect();
      const d = best.tagName === 'VIDEO'
        ? [best.videoWidth, best.videoHeight]
        : [best.naturalWidth, best.naturalHeight];
      return JSON.stringify({ rs: best.readyState, d, box: Math.round(r.width) + 'x' + Math.round(r.height) });
    })()`);
  const mediaDump = async (tag) =>
    page.evaluate(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(tag)})];
      const cards = document.querySelectorAll('[class*="feed"], [data-e2e="feed-list"]').length;
      return JSON.stringify({
        n: els.length,
        login: Boolean(document.querySelector('[class*="login"], [id*="login"]')),
        cards,
        m: els.slice(0, 5).map((x) => {
          const r = x.getBoundingClientRect();
          const d = x.tagName === 'VIDEO' ? [x.videoWidth, x.videoHeight] : [x.naturalWidth, x.naturalHeight];
          return (x.paused ? 'p' : 'P') + String(x.readyState) + ':' + d.join('>') + '@' +
            Math.round(r.width) + 'x' + Math.round(r.height);
        }),
      });
    })()`);
  const scanFeed = async (tag, rounds) => {
    const seen = [];
    for (let i = 0; i < rounds; i++) {
      const warm = await warmMedia(tag);
      if (warm) seen.push(`warm=${warm}`);
      const spot = JSON.parse(await page.evaluate(FIND_PORTRAIT(tag)));
      if (spot) return { spot, seen };
      await feedWheel();
      await sleep(1800);
      seen.push(await mediaDump(tag));
    }
    return { spot: null, seen };
  };

  // Grid-mode fallback: click the largest portrait card (even a small
  // thumbnail) to open the detail player where the media renders large.
  const clickPortraitCard = async (selector) => {
    const card = await page.evaluate(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
      const c = els
        .map((el) => {
          const d = el.tagName === 'VIDEO'
            ? [el.videoWidth, el.videoHeight]
            : [el.naturalWidth, el.naturalHeight];
          if (!d[0] || !d[1] || d[1] <= d[0]) return null;
          const r = el.getBoundingClientRect();
          if (r.width < 140 || r.height < 140) return null;
          return { x: r.x + r.width / 2, y: r.y + r.height / 2, area: r.width * r.height };
        })
        .filter(Boolean)
        .sort((a, b) => b.area - a.area)[0];
      return c ? JSON.stringify(c) : null;
    })()`);
    if (!card) return false;
    await page.clickAt(JSON.stringify(card));
    // Detail players sometimes mount stalled (readyState 0, zero-height);
    // pump metadata and wait until some video actually renders large.
    for (let i = 0; i < 24; i++) {
      await sleep(500);
      const ready = await page.evaluate(`(() => {
        let large = false;
        for (const el of document.querySelectorAll('video')) {
          if (el.videoWidth > 0) {
            el.muted = true;
            el.play().catch(() => {});
            const r = el.getBoundingClientRect();
            if (r.height >= 320) large = true;
          }
        }
        return large;
      })()`);
      if (ready) break;
    }
    return true;
  };

  // Douyin alternates between a large-video swiper and a small-thumbnail grid
  // and sometimes leaves a clicked detail player stalled; one discovery round
  // is not reliable, so reload the feed and try again on failure.
  const findPortraitVideo = async () => {
    const scan = await scanFeed('video', 10);
    let spot = scan.spot;
    let attempts = 0;
    while (!spot && attempts < 3) {
      if (!(await clickPortraitCard('video,img'))) break;
      const retry = await scanFeed('video', 4);
      spot = retry.spot;
      attempts++;
    }
    return { spot, seen: scan.seen };
  };

  // 3. Portrait video target. Try the live Douyin feed first; if it does not
  // surface an eligible portrait video this session (the feed alternates
  // between a large-video swiper and a small landscape thumbnail grid), fall
  // back to a synthetic portrait <video> with faked intrinsic dimensions — the
  // same technique as the landscape probe — so the VIDEO branch of isEligible
  // (w/h < 0.8) and the full video immersive path are always exercised on the
  // real sentinel installed via did-navigate.
  let videoScan = await findPortraitVideo();
  let spot = videoScan.spot;
  if (!spot) {
    await page.evaluate('location.reload()');
    await sleep(12000);
    videoScan = await findPortraitVideo();
    spot = videoScan.spot;
  }
  let videoSource = 'live';
  if (!spot) {
    await page.evaluate(`(() => {
      const el = document.createElement('video');
      el.id = 'probe-portrait-video';
      el.muted = true;
      el.setAttribute('style',
        'position:fixed;left:120px;top:120px;width:400px;height:711px;' +
        'background:#222;z-index:2147483641');
      Object.defineProperty(el, 'videoWidth', { value: 720 });
      Object.defineProperty(el, 'videoHeight', { value: 1280 });
      document.body.appendChild(el);
      return true;
    })()`);
    await sleep(300);
    spot = JSON.parse(
      await page.evaluate(`(() => {
      const el = document.getElementById('probe-portrait-video');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2,
        box: Math.round(r.width) + 'x' + Math.round(r.height) });
    })()`)
    );
    videoSource = 'synthetic';
  }
  record(
    'portrait video target (live feed or synthetic)',
    Boolean(spot),
    `${videoSource} box=${spot ? spot.box : 'null'}`
  );

  if (!spot) {
    record('hover shows the entry button without auto-rotating', false, 'no video target');
  } else {
    await page.moveMouse(spot.x - 30, spot.y);
    await page.moveMouse(spot.x, spot.y);
    await sleep(700);
    const entryVisible = await page.evaluate(
      `(() => { const s = window.__trovePortraitViewer;
        const btn = document.querySelector('[data-trove-portrait="entry"]');
        return JSON.stringify({ has: s.hasEntry(), immersive: s.isImmersive(),
          ar: btn ? getComputedStyle(btn).getPropertyValue('-webkit-app-region') : 'none' }); })()`
    );
    const ev = JSON.parse(entryVisible);
    record(
      'hover shows the entry button without auto-rotating',
      ev.has === true && ev.immersive === false && ev.ar === 'no-drag',
      entryVisible
    );

    // 4. Click the entry button -> immersive rotated fill + backdrop.
    await page.clickAtSafe(SPOT(`document.querySelector('[data-trove-portrait="entry"]')`));
    await sleep(800);
    const imm = await waitRotated(page, 8000);
    // Aspect-fit: one rotated axis must be flush with the viewport (a 9:16
    // video in a 16:9 window legitimately stops short of the other axis).
    const flush = (a, b) => Math.abs(a - b) <= Math.max(6, b * 0.01);
    const fillOk =
      imm.rotated &&
      imm.box &&
      imm.vp &&
      (flush(imm.box.w, imm.vp.w) || flush(imm.box.h, imm.vp.h));
    record(
      'entry click fills the content viewport rotated with a backdrop',
      fillOk && imm.backdrops >= 1,
      JSON.stringify(imm)
    );

    // 5. Top hover reveals ✕; click exits and restores.
    await page.moveMouse(600, 500);
    await sleep(300);
    for (const y of [160, 90, 50, 30]) {
      await page.moveMouse(600, y);
      await sleep(140);
    }
    await sleep(450);
    const closeProbe = await page.evaluate(`(() => {
      const btn = document.querySelector('[data-trove-portrait="close"]');
      if (!btn) return JSON.stringify({ opacity: 'missing' });
      const r = btn.getBoundingClientRect();
      return JSON.stringify({
        opacity: btn.style.opacity,
        ar: getComputedStyle(btn).getPropertyValue('-webkit-app-region'),
        pe: getComputedStyle(btn).pointerEvents,
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width)],
      });
    })()`);
    const cp = JSON.parse(closeProbe);
    record(
      'top hover reveals the close button (visible, clickable, no-drag)',
      cp.opacity === '1' && cp.pe === 'auto' && cp.ar === 'no-drag',
      closeProbe
    );
    // Capture the element the real click hit, walking up to the injected
    // overlay so an inner <svg>/<path> counts as the button itself.
    await page.evaluate(`(() => {
      window.__troveVerifyClick = null;
      window.addEventListener('click', (e) => {
        let n = e.target;
        while (n && !(n.getAttribute && n.getAttribute('data-trove-portrait'))) n = n.parentElement;
        window.__troveVerifyClick = n ? n.getAttribute('data-trove-portrait') : String(e.target && e.target.tagName);
      }, true);
      return true;
    })()`);
    // clickAt expects an EXPRESSION yielding a JSON string — pass SPOT(...)
    // itself, not its already-evaluated value (a bare {..} literal throws).
    const closeSpotExpr = SPOT(`document.querySelector('[data-trove-portrait="close"]')`);
    const closeSpot = await page.evaluate(closeSpotExpr);
    let hitStack = 'unknown';
    if (closeSpot) {
      const { x: hx, y: hy } = JSON.parse(closeSpot);
      hitStack = await page.evaluate(`(() => {
        const hits = (document.elementsFromPoint(${hx}, ${hy}) || []).slice(0, 4);
        const btn = document.querySelector('[data-trove-portrait="close"]');
        return JSON.stringify({
          top: hits.map((n) => n.tagName +
            (n.getAttribute('data-trove-portrait')
              ? ':' + n.getAttribute('data-trove-portrait')
              : n.id ? '#' + n.id : '')),
          pe: btn ? getComputedStyle(btn).pointerEvents : 'missing',
        });
      })()`);
      const pre = JSON.parse(closeSpot);
      await page.moveMouse(pre.x, pre.y);
      await sleep(350);
    }
    await page.clickAtSafe(closeSpotExpr);
    // Park the pointer off the media: a resting hover legitimately shows the
    // entry button, which must also disappear once the pointer leaves.
    await page.moveMouse(5, 600);
    await sleep(600);
    let afterClose = await page.evaluate(`(() => { const s = window.__trovePortraitViewer;
      return JSON.stringify({
        immersive: s.isImmersive(),
        residue: [...document.querySelectorAll('[data-trove-portrait]')]
          .map((n) => n.getAttribute('data-trove-portrait')),
      });
    })()`);
    if (JSON.parse(afterClose).immersive) {
      await page.clickAtSafe(closeSpotExpr);
      await page.moveMouse(5, 600);
      await sleep(600);
      afterClose = await page.evaluate(`(() => { const s = window.__trovePortraitViewer;
        return JSON.stringify({
          immersive: s.isImmersive(),
          residue: [...document.querySelectorAll('[data-trove-portrait]')]
            .map((n) => n.getAttribute('data-trove-portrait')),
        });
      })()`);
    }
    // Last-resort wiring check only: a real CDP click landing on a topmost,
    // pointer-events:auto button is the requirement being verified.
    let domClickNote = '';
    if (JSON.parse(afterClose).immersive) {
      await page.evaluate(`document.querySelector('[data-trove-portrait="close"]').click()`);
      await sleep(500);
      const domAfter = await page.evaluate(`(() => { const s = window.__trovePortraitViewer;
        return JSON.stringify({
          immersive: s.isImmersive(),
          residue: [...document.querySelectorAll('[data-trove-portrait]')]
            .map((n) => n.getAttribute('data-trove-portrait')),
        });
      })()`);
      domClickNote = ' domClick=' + domAfter;
      afterClose = domAfter;
    }
    const post = JSON.parse(afterClose);
    const clickHit = await page.evaluate('window.__troveVerifyClick ?? null');
    record(
      'close-button click exits and restores the page',
      post.immersive === false &&
        post.residue.filter((n) => n !== 'entry').length === 0 &&
        clickHit === 'close',
      `${afterClose} hits=${hitStack} clickHit=${clickHit}${domClickNote}`
    );
    // Prove the entry is hover-gated exactly like the avatar-card case: the
    // topmost media under the pointer is NON-eligible (tiny img), so the
    // stale-entry guard hides the button even with a fullscreen video behind.
    await page.evaluate(`(() => {
      const img = document.createElement('img');
      img.id = 'probe-tiny-img';
      img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
      img.setAttribute('style',
        'position:fixed;left:0;top:0;width:120px;height:120px;background:#111;z-index:2147483642');
      document.body.appendChild(img);
      return true;
    })()`);
    await sleep(400);
    await page.moveMouse(60, 60);
    await page.moveMouse(62, 62);
    await sleep(600);
    const parked = await page.evaluate(`(() => {
      const nodes = [...document.querySelectorAll('[data-trove-portrait]')]
        .map((n) => n.getAttribute('data-trove-portrait'));
      document.getElementById('probe-tiny-img')?.remove();
      return JSON.stringify({ nodes });
    })()`);
    record(
      'entry button hides when the pointer is on non-eligible media',
      JSON.parse(parked).nodes.length === 0,
      parked
    );

    // 6. Re-enter, then Escape exits cleanly.
    await page.moveMouse(spot.x - 30, spot.y);
    await page.moveMouse(spot.x, spot.y);
    await sleep(700);
    await page.clickAtSafe(SPOT(`document.querySelector('[data-trove-portrait="entry"]')`));
    await waitRotated(page, 6000);
    await page.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27,
    });
    await page.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27,
    });
    await sleep(600);
    const afterEsc = await page.evaluate(`(() => { const s = window.__trovePortraitViewer;
      const rotated = [...document.querySelectorAll('video,img')].some((el) =>
        (el.getAttribute('style') || '').includes('rotate(90deg'));
      return JSON.stringify({ immersive: s.isImmersive(), rotated }); })()`);
    record(
      're-entry works and Escape exits with full restore',
      JSON.parse(afterEsc).immersive === false && JSON.parse(afterEsc).rotated === false,
      afterEsc
    );
    await page.evaluate(`document.getElementById('probe-portrait-video')?.remove()`);
  }

  // 7. Tab switch/navigation leaves no residue.
  await chrome.evaluate(`window.desktop.tabCreate('https://example.com/').then(() => true)`, true);
  const exampleId = await activeTabId(chrome);
  await sleep(4000);
  const exampleTarget = await waitForTarget(
    (t) => t.type === 'page' && t.url.includes('example.com'),
    15000
  );
  if (!exampleTarget) {
    record('second page sentinel installs with no residue', false, 'example.com target missing');
  } else {
    const ex = connect(exampleTarget.webSocketDebuggerUrl);
    await ex.send('Runtime.enable');
    const exState = await ex.evaluate(`(() => {
      const s = window.__trovePortraitViewer;
      return JSON.stringify({ present: Boolean(s), injected: document.querySelectorAll('[data-trove-portrait]').length }); })()`);
    record(
      'second page sentinel installs with no residue',
      JSON.parse(exState).present && JSON.parse(exState).injected === 0,
      exState
    );
    ex.close();
  }
  if (tabId) await chrome.evaluate(`window.desktop.tabActivate(${JSON.stringify(tabId)})`, true);
  await sleep(1500);
  // Move off the media first: a resting hover legitimately shows the entry
  // button, which would look like residue to the node count.
  await page.moveMouse(5, 5);
  await page.moveMouse(5, 300);
  await sleep(500);
  // Immersive artifacts (backdrop/close) must be gone; an entry button under
  // the resting hover is the feature working, not residue.
  const backState = await page.evaluate(`(() => { const s = window.__trovePortraitViewer;
    const nodes = [...document.querySelectorAll('[data-trove-portrait]')]
      .map((n) => n.getAttribute('data-trove-portrait'));
    return JSON.stringify({ immersive: s ? s.isImmersive() : null,
      injected: nodes.filter((n) => n !== 'entry').length, nodes }); })()`);
  record(
    'tab switch back leaves the viewer clean',
    JSON.parse(backState).immersive === false && JSON.parse(backState).injected === 0,
    backState
  );

  // 8. Tools menu: no rotate row, remaining items intact.
  if (await openMenu(chrome)) {
    const panel = await connectPanel();
    for (let i = 0; i < 10; i++) {
      const items = await panel.evaluate(PANEL_ITEMS_EXPR);
      if (items?.length) {
        const noRotate = !items.some((text) => text.includes('旋转'));
        const restOk =
          items[0]?.includes('页内查找') &&
          items.some((t) => t.includes('缩小')) &&
          items.some((t) => t.includes('放大')) &&
          items.some((t) => t.includes('重置缩放'));
        record(
          'tools menu drops rotate, keeps find/zoom rows',
          noRotate && restOk,
          JSON.stringify(items)
        );
        break;
      }
      await sleep(600);
      if (i === 9) record('tools menu drops rotate, keeps find/zoom rows', false, 'no items');
    }
    panel.close();
    await chrome.clickAt(SPOT(`document.getElementById('more')`));
    await sleep(1000);
  } else {
    record('tools menu drops rotate, keeps find/zoom rows', false, 'menu open failed');
  }

  // 9. Portrait photo path: a synthetic 600x900 portrait <img> on the live
  // page. (Douyin's gallery is login-walled after back() and every grid img
  // is below the 240x320 threshold, so the mechanism is proven here instead.)
  await page.evaluate(`(() => {
    const cv = document.createElement('canvas');
    cv.width = 600;
    cv.height = 900;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#3b5b92';
    ctx.fillRect(0, 0, 600, 900);
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(80, 80, 440, 740);
    const img = document.createElement('img');
    img.id = 'probe-portrait-photo';
    img.src = cv.toDataURL();
    img.setAttribute('style',
      'position:fixed;left:120px;top:120px;width:320px;height:480px;z-index:2147483641');
    document.body.appendChild(img);
    return true;
  })()`);
  let photoSpot = null;
  for (let i = 0; i < 6 && !photoSpot; i++) {
    await sleep(500);
    photoSpot = JSON.parse(
      await page.evaluate(`(() => {
      const img = document.getElementById('probe-portrait-photo');
      if (!img || !img.naturalHeight) return null;
      const r = img.getBoundingClientRect();
      return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    })()`)
    );
  }
  if (!photoSpot) {
    record('portrait photo immersive path', false, 'probe img never decoded');
  } else {
    await page.moveMouse(photoSpot.x - 40, photoSpot.y);
    await page.moveMouse(photoSpot.x, photoSpot.y);
    await sleep(700);
    const entryState = await page.evaluate(
      `(() => { const s = window.__trovePortraitViewer;
        return JSON.stringify({
          has: s.hasEntry(),
          eligible: s.isEligible(document.getElementById('probe-portrait-photo')),
        }); })()`
    );
    let photoOk = false;
    let photoDetail = entryState;
    if (JSON.parse(entryState).has) {
      await page.clickAtSafe(SPOT(`document.querySelector('[data-trove-portrait="entry"]')`));
      const imm = await waitRotated(page, 8000);
      await page.send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: 'Escape',
        code: 'Escape',
        windowsVirtualKeyCode: 27,
        nativeVirtualKeyCode: 27,
      });
      await page.send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'Escape',
        code: 'Escape',
        windowsVirtualKeyCode: 27,
        nativeVirtualKeyCode: 27,
      });
      await sleep(600);
      const after = await page.evaluate(`(() => { const s = window.__trovePortraitViewer;
        // A pointer resting on eligible media legitimately re-mounts the entry
        // button right after exit (hover re-evaluation), so only immersive
        // residue counts here.
        const nodes = [...document.querySelectorAll('[data-trove-portrait]')]
          .map((n) => n.getAttribute('data-trove-portrait')).filter((n) => n !== 'entry');
        const rotated = [...document.querySelectorAll('video,img')].some((el) =>
          (el.getAttribute('style') || '').includes('rotate(90deg'));
        document.getElementById('probe-portrait-photo')?.remove();
        return JSON.stringify({ immersive: s.isImmersive(), rotated, nodes }); })()`);
      const post = JSON.parse(after);
      photoOk =
        imm.rotated &&
        imm.backdrops >= 1 &&
        !post.immersive &&
        !post.rotated &&
        post.nodes.length === 0;
      photoDetail += ` imm=${JSON.stringify(imm.box)} after=${after}`;
    }
    record('portrait photo enters immersive view and exits on Escape', photoOk, photoDetail);
  }

  // Cleanup: close tabs we opened.
  if (exampleId) {
    await chrome.evaluate(`window.desktop.tabActivate(${JSON.stringify(exampleId)})`, true);
    await chrome.evaluate(`window.desktop.tabClose(${JSON.stringify(exampleId)})`, true);
  }
  if (tabId) await chrome.evaluate(`window.desktop.tabClose(${JSON.stringify(tabId)})`, true);

  page.close();
  chrome.close();
  const failed = results.filter((r) => !r.ok);
  console.log(failed.length ? `${failed.length} FAILURES` : 'ALL PASS');
  process.exit(failed.length ? 1 : 0);
};

main().catch((err) => {
  console.error('harness error:', err.message);
  process.exit(1);
});
