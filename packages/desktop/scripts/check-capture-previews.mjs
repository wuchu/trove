import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import WebSocket from 'ws';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptDir, '..');
const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-preview-live-'));
const profile = path.join(tmp, 'profile');
const debugPort = 9462;
const inspectPort = 9463;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let value = 0xffffffff;
  for (const byte of buffer) {
    value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** Incompressible RGBA noise so the fixture clears the 10 KB capture minimum. */
function makePng(width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  const noise = randomBytes(stride * height);
  for (let y = 0; y < height; y += 1) {
    noise.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const imageA = makePng(300, 300);
const imageB = makePng(300, 300);
const imagePortrait = makePng(240, 360);
const imageWide = makePng(420, 220);

const keyPath = path.join(tmp, 'key.pem');
const certPath = path.join(tmp, 'cert.pem');
const cnfPath = path.join(tmp, 'san.cnf');
fs.writeFileSync(
  cnfPath,
  '[req]\ndistinguished_name=dn\nx509_extensions=v3\n[dn]\n[v3]\nsubjectAltName=IP:127.0.0.1\n'
);
execFileSync(
  'openssl',
  [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    keyPath,
    '-out',
    certPath,
    '-days',
    '1',
    '-subj',
    '/CN=127.0.0.1',
    '-config',
    cnfPath,
  ],
  { stdio: 'ignore' }
);

const PAGE = `<!doctype html><html><head><title>Capture Fixture</title></head>
<body style="margin:0;background:#222">
<img src="/img-a.png" width="300" height="300">
<img src="/img-a-copy.png" width="300" height="300">
<img src="/img-b.png" width="300" height="300">
<img src="/img-portrait.png" width="240" height="360">
<img src="/img-wide.png" width="420" height="220">
</body></html>`;

const server = https.createServer(
  { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
  (req, res) => {
    const url = new URL(req.url ?? '/', 'https://127.0.0.1');
    if (url.pathname === '/img-a.png' || url.pathname === '/img-a-copy.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(imageA);
      return;
    }
    if (url.pathname === '/img-b.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(imageB);
      return;
    }
    if (url.pathname === '/img-portrait.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(imagePortrait);
      return;
    }
    if (url.pathname === '/img-wide.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(imageWide);
      return;
    }
    if (url.pathname === '/page') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(PAGE);
      return;
    }
    res.writeHead(404).end('not found');
  }
);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `https://127.0.0.1:${server.address().port}`;

const child = spawn(
  electronBinary,
  [
    '.',
    `--remote-debugging-port=${debugPort}`,
    `--inspect=${inspectPort}`,
    `--user-data-dir=${profile}`,
    '--ignore-certificate-errors',
  ],
  {
    cwd: desktopDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BMR_PROFILE: 'development', BMR_HOME: path.join(tmp, 'data') },
  }
);
let stderr = '';
child.stderr?.on('data', (chunk) => {
  stderr += String(chunk);
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return true;
    await sleep(100);
  }
  return predicate();
}

async function waitForValue(predicate, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value) return value;
    await sleep(100);
  }
  return null;
}

async function targets() {
  return fetch(`http://127.0.0.1:${debugPort}/json/list`).then((response) => response.json());
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const pending = new Map();
  ws.on('message', (raw) => {
    const message = JSON.parse(String(raw));
    const resolve = pending.get(message.id);
    if (!resolve) return;
    pending.delete(message.id);
    resolve(message);
  });
  const ready = new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++seq;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression, { userGesture = false } = {}) => {
    const message = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture,
    });
    if (message.result?.exceptionDetails) {
      throw new Error(String(message.result.exceptionDetails.text ?? 'evaluate failed'));
    }
    return message.result?.result?.value;
  };
  return ready.then(() => ({ ws, send, evaluate }));
}

const result = { ok: false };

async function screenshot(page, file) {
  await page.send('Page.enable');
  const shot = await page.send('Page.captureScreenshot', { format: 'png' });
  if (shot.result?.data) fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
}

try {
  const chromeReady = await waitFor(async () => {
    const list = await targets().catch(() => []);
    return list.some((entry) => entry.url.endsWith('/pages/index.html'));
  }, 30_000);
  if (!chromeReady) throw new Error('chrome target did not appear');
  const chromeTarget = (await targets()).find((entry) => entry.url.endsWith('/pages/index.html'));
  const chrome = await connect(chromeTarget.webSocketDebuggerUrl);

  const backendUp = await waitForValue(async () => {
    const state = await chrome.evaluate('window.desktop.backendGetState()');
    return state?.status === 'running' ? state : null;
  }, 45_000);
  if (!backendUp) throw new Error('backend did not reach running state');
  result.backendBase = backendUp.httpBaseUrl;

  await chrome.evaluate(`window.desktop.tabCreate(${JSON.stringify(`${origin}/page`)})`);
  const tabId = await waitForValue(async () => {
    const state = await chrome.evaluate('window.desktop.tabsGetState()');
    const active = state?.tabs.find((tab) => tab.active);
    return active && !active.loading && active.url.includes('/page') ? active.id : null;
  }, 15_000);
  if (!tabId) throw new Error('fixture tab did not load');

  const started = await chrome.evaluate(`window.desktop.captureStart(${JSON.stringify(tabId)})`);
  result.start = { ok: started?.ok === true, status: started?.state?.status ?? null };
  const pageTarget = await waitForValue(async () => {
    const list = await targets();
    return list.find((entry) => entry.url.endsWith('/page')) ?? null;
  }, 15_000);
  result.pageImages = pageTarget
    ? await connect(pageTarget.webSocketDebuggerUrl).then((page) => {
        setTimeout(() => page.ws.close(), 4000);
        return page.evaluate(
          `Array.from(document.images).map((img) => ({ src: img.getAttribute('src'), w: img.naturalWidth }))`
        );
      })
    : null;
  await chrome.evaluate('window.desktop.reload()');

  const snapshot = await waitForValue(async () => {
    const state = await chrome.evaluate(`window.desktop.captureGetState(${JSON.stringify(tabId)})`);
    if (state && state.events?.length) {
      result.captureState = {
        status: state.status,
        counters: state.counters,
        events: state.events.slice(0, 6),
      };
    }
    return state && state.recentItems?.length >= 3 ? state : null;
  }, 30_000);
  result.capture = snapshot
    ? {
        saved: snapshot.counters.saved,
        duplicates: snapshot.counters.duplicate,
        items: snapshot.recentItems.length,
        duplicateItems: snapshot.recentItems.filter((item) => item.duplicate).length,
      }
    : null;
  if (!snapshot) throw new Error('capture did not record recent items');

  await chrome.evaluate(`document.querySelector('#toggle-capture')?.click()`);
  const panelTarget = await waitForValue(async () => {
    const list = await targets();
    return list.find((entry) => entry.url.endsWith('/capture.html')) ?? null;
  }, 15_000);
  if (!panelTarget) throw new Error('capture panel target did not appear');
  const panel = await connect(panelTarget.webSocketDebuggerUrl);

  const galleryReady = await waitFor(
    () =>
      panel.evaluate(
        `document.querySelectorAll('.capture-recent-item').length >= 3 &&
         Array.from(document.querySelectorAll('.capture-recent-item img')).some((img) => img.naturalWidth > 0)`
      ),
    20_000
  );
  result.gallery = await panel.evaluate(`(() => ({
    tiles: document.querySelectorAll('.capture-recent-item').length,
    badges: document.querySelectorAll('.capture-recent-badge').length,
    thumbSrc: document.querySelector('.capture-recent-item img')?.getAttribute('src') ?? null,
    loaded: Array.from(document.querySelectorAll('.capture-recent-item img')).filter(
      (img) => img.naturalWidth > 0
    ).length,
    empty: document.body.textContent.includes('抓到的内容会在这里显示预览'),
  }))()`);
  result.gallery.ready = galleryReady;

  result.layout = await panel.evaluate(`(() => {
    const panelRoot = document.querySelector('#capture');
    const tile = document.querySelector('.capture-recent-item');
    const thumb = tile?.querySelector('.capture-recent-thumb');
    const tileRect = tile?.getBoundingClientRect();
    const thumbRect = thumb?.getBoundingClientRect();
    return {
      scrollWidth: panelRoot.scrollWidth,
      clientWidth: panelRoot.clientWidth,
      tileWidth: Math.round(tileRect?.width ?? 0),
      tileHeight: Math.round(tileRect?.height ?? 0),
      thumbWidth: Math.round(thumbRect?.width ?? 0),
      thumbHeight: Math.round(thumbRect?.height ?? 0),
    };
  })()`);
  await screenshot(panel, process.env.CAPTURE_CHECK_SHOT ?? '/tmp/capture-gallery.png');
  await panel.evaluate(`document.querySelector('.capture-recent-item')?.click()`);
  result.preview = await panel.evaluate(`(() => ({
    open: Boolean(document.querySelector('.capture-preview-overlay')),
    image: document.querySelector('.capture-preview-overlay img')?.getAttribute('src') ?? null,
    video: Boolean(document.querySelector('.capture-preview-overlay video')),
    closeLabel: document.querySelector('.capture-preview-close')?.getAttribute('aria-label') ?? null,
  }))()`);
  result.preview.loaded = await waitFor(
    () =>
      panel.evaluate(
        `(() => {
          const img = document.querySelector('.capture-preview-overlay img');
          return img ? img.naturalWidth > 0 : false;
        })()`
      ),
    5000
  );
  await panel.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await sleep(200);
  result.preview.closed = !(await panel.evaluate(
    `Boolean(document.querySelector('.capture-preview-overlay'))`
  ));

  const beforeScan = await chrome.evaluate(
    `window.desktop.captureGetState(${JSON.stringify(tabId)})`
  );
  await panel.evaluate(
    `Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.includes('抓取本页'))?.click()`
  );
  const candidatesReady = await waitFor(
    () => panel.evaluate(`document.querySelectorAll('.candidate').length >= 3`),
    15_000
  );
  await panel.evaluate(`document.querySelector('.candidate')?.scrollIntoView()`);
  const previewsReady = await waitFor(
    () =>
      panel.evaluate(
        `Array.from(document.querySelectorAll('.candidate-thumb img')).some((img) => img.naturalWidth > 0)`
      ),
    20_000
  );
  result.candidates = await panel.evaluate(`(() => ({
    rows: document.querySelectorAll('.candidate').length,
    previews: document.querySelectorAll('.candidate-thumb img').length,
    loaded: Array.from(document.querySelectorAll('.candidate-thumb img')).filter(
      (img) => img.naturalWidth > 0
    ).length,
    fallbackIcons: document.querySelectorAll('.candidate-thumb-icon').length,
    dataSrc: document.querySelector('.candidate-thumb img')?.getAttribute('src')?.slice(0, 22) ?? null,
  }))()`);
  result.candidates.ready = candidatesReady && previewsReady;

  const afterScan = await chrome.evaluate(
    `window.desktop.captureGetState(${JSON.stringify(tabId)})`
  );
  result.countersUntouched =
    afterScan.counters.saved === beforeScan.counters.saved &&
    afterScan.counters.bytesSaved === beforeScan.counters.bytesSaved &&
    afterScan.events.length === beforeScan.events.length;

  await chrome.evaluate(`window.desktop.captureStop(${JSON.stringify(tabId)})`);
  const stopped = await waitForValue(async () => {
    const state = await chrome.evaluate(`window.desktop.captureGetState(${JSON.stringify(tabId)})`);
    return state?.status === 'stopped' ? state : null;
  }, 10_000);
  result.stoppedGallery = await panel.evaluate(
    `document.querySelectorAll('.capture-recent-item').length`
  );
  result.stopped = stopped?.status ?? null;

  const thumbBase = result.gallery.thumbSrc?.startsWith(backendUp.httpBaseUrl);
  result.ok =
    result.capture?.items >= 3 &&
    result.capture?.duplicates >= 1 &&
    result.capture?.duplicateItems >= 1 &&
    result.gallery.ready === true &&
    result.gallery.tiles >= 3 &&
    result.gallery.badges >= 1 &&
    result.gallery.loaded >= 3 &&
    result.gallery.empty === false &&
    thumbBase === true &&
    result.preview.open === true &&
    typeof result.preview.image === 'string' &&
    result.preview.image.includes('/files/') &&
    result.preview.video === false &&
    result.preview.loaded === true &&
    result.preview.closeLabel === '关闭预览' &&
    result.preview.closed === true &&
    result.layout.scrollWidth <= result.layout.clientWidth + 1 &&
    result.layout.thumbHeight >= 60 &&
    result.layout.thumbWidth >= 100 &&
    result.candidates.ready === true &&
    result.candidates.rows >= 3 &&
    result.candidates.loaded >= 1 &&
    result.candidates.dataSrc === 'data:image/png;base64,' &&
    result.countersUntouched === true &&
    result.stopped === 'stopped' &&
    result.stoppedGallery >= 3;

  chrome.ws.close();
  panel.ws.close();
} catch (error) {
  result.error = String(error);
  result.stderr = stderr.slice(-4000);
} finally {
  child.kill('SIGTERM');
  await sleep(800);
  try {
    child.kill('SIGKILL');
  } catch {
    // Already gone.
  }
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
