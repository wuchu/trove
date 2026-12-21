// Live harness for simplify-capture-panel task 7.2.
// Built on the proven check-capture-previews.mjs flow (same server shapes,
// same CDP timing) and extended: CSS background + video poster auto-capture,
// tiny-image skip, per-host video config (refuse when off, re-download when
// set), corrupt-video failed entry, feed rows + expandable detail panes,
// tab-scoped feed, and videoCaptureByHost persistence across restart.
// Isolated dev profile + temp BMR_HOME; no production data.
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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-feed-live-'));
const profile = path.join(tmp, 'profile');
const debugPort = Number(process.env.CAPTURE_FEED_CHECK_PORT ?? 9462);
const inspectPort = debugPort + 1;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const problems = [];
const notes = [];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) {
      // Mirrors check-capture-previews.mjs on purpose (>>> 1, not >>> 8):
      // Chromium renders these PNGs, but spec-valid CRC fixtures get their
      // encoded body discarded before the debugger reads it, so
      // Network.getResponseBody comes back empty for every image.
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let value = 0xffffffff;
  for (const byte of buffer) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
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
function makePng(width, height, { noise = true } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  const bytes = noise ? randomBytes(stride * height) : Buffer.alloc(stride * height, 7);
  for (let y = 0; y < height; y += 1)
    bytes.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const imageBig = makePng(300, 300);
const posterImg = makePng(320, 180);
const bgImg = makePng(220, 220);
const imageTiny = makePng(40, 40, { noise: false });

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

let ffmpegStatic = null;
try {
  ffmpegStatic = require('ffmpeg-static');
} catch {
  notes.push('ffmpeg-static missing: video phases skipped');
}
const videoPath = path.join(tmp, 'clip.mp4');
if (ffmpegStatic) {
  execFileSync(
    ffmpegStatic,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=320x180:rate=24',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440',
      '-t',
      '12',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-b:v',
      '300k',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      videoPath,
    ],
    { stdio: 'ignore' }
  );
}
const hasVideo = Boolean(ffmpegStatic) && fs.existsSync(videoPath);

const PAGE = `<!doctype html><html><head><title>Capture Feed Fixture</title>
<style>#bgbox{width:220px;height:220px;background-image:url('/bg.png')}</style></head>
<body style="margin:0;background:#222">
<img src="/img-big.png" width="300" height="300">
<img src="/tiny.png" width="40" height="40">
<div id="bgbox"></div>
${hasVideo ? '<video id="vid" width="320" height="180" poster="/poster.png"></video>' : ''}
</body></html>`;

const server = https.createServer(
  { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
  (req, res) => {
    const url = new URL(req.url ?? '/', 'https://127.0.0.1');
    if (url.pathname === '/img-big.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(imageBig);
      return;
    }
    if (url.pathname === '/tiny.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(imageTiny);
      return;
    }
    if (url.pathname === '/bg.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(bgImg);
      return;
    }
    if (url.pathname === '/poster.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(posterImg);
      return;
    }
    if ((url.pathname === '/clip.mp4' || url.pathname === '/clip-r2.mp4') && hasVideo) {
      const buf = fs.readFileSync(videoPath);
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Length': buf.length,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      });
      res.end(buf);
      return;
    }
    if (url.pathname === '/corrupt.mp4') {
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' });
      res.end(randomBytes(150 * 1024));
      return;
    }
    if (url.pathname === '/bad.mp4') {
      res.writeHead(503, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' });
      res.end('gone');
      return;
    }
    if (url.pathname === '/page' || url.pathname === '/other') {
      const html =
        url.pathname === '/page'
          ? PAGE
          : '<!doctype html><title>Other Tab</title><body>no media here</body>';
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(html);
      return;
    }
    res.writeHead(404).end('not found');
  }
);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `https://127.0.0.1:${server.address().port}`;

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

function launch() {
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
  return { child, getStderr: () => stderr };
}

async function captureState(chrome, tabId) {
  return chrome.evaluate(`window.desktop.captureGetState(${JSON.stringify(tabId)})`);
}
async function backendRequest(chrome, method, params) {
  return chrome.evaluate(
    `window.desktop.backendRequest(${JSON.stringify(method)}, ${JSON.stringify(params)})`
  );
}
const evUrl = (e) => String(e.sourceUrl ?? e.url ?? e.videoUrl ?? '');
const evPath = (e) => evUrl(e).split('?')[0];

let electron = null;
try {
  electron = launch();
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

  await chrome.evaluate(`window.desktop.tabCreate(${JSON.stringify(`${origin}/page`)})`);
  const tabId = await waitForValue(async () => {
    const state = await chrome.evaluate('window.desktop.tabsGetState()');
    const active = state?.tabs.find((tab) => tab.active);
    return active && !active.loading && active.url.includes('/page') ? active.id : null;
  }, 15_000);
  if (!tabId) throw new Error('fixture tab did not load');

  const started = await chrome.evaluate(`window.desktop.captureStart(${JSON.stringify(tabId)})`);
  if (started?.ok !== true)
    problems.push(`captureStart failed: ${JSON.stringify(started?.status ?? started)}`);
  const pageTarget = await waitForValue(async () => {
    const list = await targets();
    return list.find((entry) => entry.url === `${origin}/page`) ?? null;
  }, 15_000);
  const page = pageTarget ? await connect(pageTarget.webSocketDebuggerUrl) : null;
  if (page) {
    page
      .evaluate(
        `Array.from(document.images).map((img) => ({ src: img.getAttribute('src'), w: img.naturalWidth }))`
      )
      .then((v) =>
        notes.push(
          `page images at connect: ${JSON.stringify(v?.map?.((i) => `${i.src}:${i.w}`) ?? v)}`
        )
      )
      .catch(() => undefined);
  }
  await chrome.evaluate('window.desktop.reload()');

  // --- Phase 1: images (incl. CSS background + video poster) auto-capture ---
  const snap1 = await waitForValue(async () => {
    const state = await captureState(chrome, tabId);
    const saved = (state?.events ?? []).filter((e) => e.kind === 'image-saved');
    return saved.length >= 3 ? state : null;
  }, 30_000);
  if (!snap1) problems.push('phase 1: no batch of >=3 image-saved events after reload');
  const findEv = (state, suffix, kind) =>
    (state?.events ?? []).find(
      (e) => evPath(e).endsWith(suffix) && (kind === undefined || e.kind === kind)
    );
  const imgEv = snap1 && findEv(snap1, '/img-big.png', 'image-saved');
  const bgEv = snap1 && findEv(snap1, '/bg.png', 'image-saved');
  const posterEv = snap1 && findEv(snap1, '/poster.png', 'image-saved');
  if (!imgEv) problems.push('phase 1: <img> not saved');
  if (!bgEv) problems.push('phase 1: CSS background image not saved');
  if (hasVideo && !posterEv) problems.push('phase 1: video poster not saved');
  const tinyEv = snap1 ? findEv(snap1, '/tiny.png') : null;
  if (tinyEv?.kind !== 'image-skipped' || tinyEv?.reason !== 'too-small') {
    problems.push(
      `phase 1: tiny.png not skipped too-small: ${JSON.stringify({ k: tinyEv?.kind, r: tinyEv?.reason })}`
    );
  }
  notes.push(
    `phase1 img/bg/poster saved=${Boolean(imgEv)}/${Boolean(bgEv)}/${Boolean(posterEv)} tiny=${JSON.stringify({ k: tinyEv?.kind, r: tinyEv?.reason, size: tinyEv?.size })}`
  );
  const lastState = snap1 ?? (await captureState(chrome, tabId));
  notes.push(
    `phase1-all-events=${JSON.stringify((lastState?.events ?? []).slice(0, 16).map((e) => `${e.kind}:${evPath(e).split('/').pop()}:${e.reason ?? ''}:${e.size ?? ''}`))}`
  );
  const counters1 = snap1?.counters ?? {};
  if ((counters1.videosSaved ?? 0) > 0)
    problems.push('phase 1: videos saved before enabling the domain');

  // --- Phase 1b: unconfigured host must refuse an element video ---
  if (hasVideo && page) {
    const marker = `e=1&t=${Date.now()}`;
    const countDisabled = async () => {
      const state = await captureState(chrome, tabId);
      return (state?.events ?? []).filter(
        (e) => e.kind === 'video-skipped' && e.reason === 'video-disabled'
      ).length;
    };
    const disabledBefore = await countDisabled();
    await page.evaluate(
      `(() => { const v = document.createElement('video'); v.src='/clip.mp4?${marker}'; v.style.width='320px'; document.body.appendChild(v); v.play().catch(() => undefined); return 'go'; })()`
    );
    const refused = await waitFor(async () => (await countDisabled()) > disabledBefore, 12_000);
    if (refused) {
      notes.push('phase1b: unconfigured host refused video (video-disabled)');
    } else {
      const state = await captureState(chrome, tabId);
      problems.push(
        `phase 1b: no new video-skipped video-disabled event: ${JSON.stringify(
          (state?.events ?? [])
            .filter((e) => String(e.kind).startsWith('video-'))
            .map((e) => `${e.kind}:${e.reason ?? ''}`)
            .slice(0, 8)
        )}`
      );
    }
  }

  // --- Phase 2: per-domain video config → re-download queue ---
  const setRes = await backendRequest(chrome, 'updateConfig', {
    updates: { videoCaptureByHost: { '127.0.0.1': { mode: 're-download', fillGaps: true } } },
  });
  notes.push(`config set ok=${setRes?.result?.success !== false}`);
  if (hasVideo && page) {
    await page.evaluate(`(() => {
      const mk = (src, id) => {
        const v = document.createElement('video');
        v.id = id;
        v.src = src;
        v.preload = 'auto';
        v.style.width = '320px';
        document.body.appendChild(v);
        v.play().catch(() => undefined);
      };
      mk('/clip-r2.mp4', 'vr2');
      mk('/corrupt.mp4', 'vc');
      mk('/bad.mp4', 'vb');
      return 'injected';
    })()`);
    const phase2 = await waitForValue(async () => {
      const state = await captureState(chrome, tabId);
      const evs = state?.events ?? [];
      const done =
        evs.some((e) => e.kind === 'video-downloading' && evUrl(e).includes('clip-r2')) &&
        evs.some(
          (e) =>
            ['video-saved', 'video-muxed', 'video-assembled'].includes(e.kind) &&
            evUrl(e).includes('clip-r2')
        ) &&
        evs.some((e) => e.kind === 'video-failed' && evUrl(e).includes('corrupt')) &&
        evs.some((e) => e.kind === 'video-skipped' && evUrl(e).includes('bad.mp4'));
      return done ? state : null;
    }, 60_000);
    if (!phase2) {
      const state = await captureState(chrome, tabId);
      problems.push(
        `phase 2: video pipeline states missing: ${JSON.stringify(
          (state?.events ?? [])
            .filter((e) => String(e.kind).startsWith('video-'))
            .map((e) => `${e.kind}:${evPath(e).split('/').pop()}`)
            .slice(0, 12)
        )}`
      );
    } else {
      notes.push(`phase2 ok; counters=${JSON.stringify(phase2.counters)}`);
    }
  }

  // --- Panel: open feed, check rows + detail panes ---
  await chrome.evaluate(`document.querySelector('#toggle-capture')?.click()`);
  const panelTarget = await waitForValue(async () => {
    const list = await targets();
    return list.find((entry) => entry.url.endsWith('/capture.html')) ?? null;
  }, 15_000);
  if (!panelTarget) throw new Error('capture panel target did not appear');
  const panel = await connect(panelTarget.webSocketDebuggerUrl);
  await waitFor(
    async () =>
      (await panel.evaluate(`document.querySelectorAll('.capture-feed-item').length`)) >= 3,
    15_000
  );
  const rowCount = await panel.evaluate(`document.querySelectorAll('.capture-feed-item').length`);
  if (rowCount < 3) problems.push(`feed shows too few rows: ${rowCount}`);
  else notes.push(`feed rows=${rowCount}`);

  async function expandDetail(urlPart) {
    const ok = await panel.evaluate(`(() => {
      const row = Array.from(document.querySelectorAll('.capture-feed-item')).find((r) => r.textContent.includes(${JSON.stringify(urlPart)}));
      if (!row) return 'norow';
      row.querySelector('.capture-feed-expand')?.click();
      return 'clicked';
    })()`);
    await sleep(600);
    const text = await panel.evaluate(`(() => {
      const row = Array.from(document.querySelectorAll('.capture-feed-item')).find((r) => r.textContent.includes(${JSON.stringify(urlPart)}));
      return row?.querySelector('.capture-feed-details')?.textContent ?? '';
    })()`);
    return { ok, text };
  }
  const skippedDetail = await expandDetail('tiny.png');
  if (skippedDetail.ok !== 'clicked' || !skippedDetail.text.includes('来源')) {
    problems.push(`skipped detail pane missing: ${JSON.stringify(skippedDetail).slice(0, 200)}`);
  }
  if (hasVideo) {
    const failedDetail = await expandDetail('corrupt.mp4');
    if (failedDetail.ok !== 'clicked' || !/150/.test(failedDetail.text)) {
      problems.push(
        `failed video detail pane missing size: ${JSON.stringify(failedDetail).slice(0, 200)}`
      );
    }
  }
  const savedImgDetail = await expandDetail('img-big.png');
  if (savedImgDetail.ok !== 'clicked' || !savedImgDetail.text.includes('来源')) {
    problems.push('saved image detail pane missing');
  }
  page?.ws.close();
  panel.ws.close();

  // --- Tab scoping: other tab shows empty feed; back restores ---
  const scope = await (async () => {
    await chrome.evaluate(`window.desktop.tabCreate(${JSON.stringify(`${origin}/other`)})`);
    const otherId = await waitForValue(async () => {
      const state = await chrome.evaluate('window.desktop.tabsGetState()');
      const active = state?.tabs.find((tab) => tab.active);
      return active && !active.loading && active.url.includes('/other') ? active.id : null;
    }, 15_000);
    if (!otherId) return { err: 'other tab did not load' };
    await chrome.evaluate(`window.desktop.tabActivate(${JSON.stringify(otherId)})`);
    await sleep(800);
    const p2 = await connect(
      (await targets()).find((entry) => entry.url.endsWith('/capture.html')).webSocketDebuggerUrl
    );
    await sleep(800);
    const other = await p2.evaluate(`(() => ({
      rows: document.querySelectorAll('.capture-feed-item').length,
      empty: Boolean(document.querySelector('.capture-feed-empty')),
    }))()`);
    await chrome.evaluate(`window.desktop.tabActivate(${JSON.stringify(tabId)})`);
    await sleep(1200);
    const back = await p2.evaluate(`document.querySelectorAll('.capture-feed-item').length`);
    p2.ws.close();
    return { other, back };
  })();
  notes.push(
    `tab scope: other=${JSON.stringify(scope?.other)} back=${scope?.back} err=${scope?.err ?? ''}`
  );
  if (scope?.err) problems.push(`tab scoping: ${scope.err}`);
  if (scope?.other && scope.other.rows !== 0)
    problems.push(`other tab leaked events: ${JSON.stringify(scope.other)}`);
  if (typeof scope?.back === 'number' && scope.back < 3)
    problems.push(`feed not restored after tabActivate back: ${scope.back}`);

  chrome.ws.close();
  electron.child.kill('SIGTERM');
  await sleep(2000);
  if (electron.child.exitCode === null) electron.child.kill('SIGKILL');
  await sleep(500);
  electron = null;

  // --- Restart persistence: same profile, videoCaptureByHost survives ---
  electron = launch();
  const chrome2Target = await waitForValue(async () => {
    const list = await targets().catch(() => []);
    return list.find((entry) => entry.url.endsWith('/pages/index.html')) ?? null;
  }, 40_000);
  if (!chrome2Target) throw new Error('relaunch: chrome target missing');
  const chrome2 = await connect(chrome2Target.webSocketDebuggerUrl);
  const cfg2 = await waitForValue(async () => {
    const res = await chrome2.evaluate(`window.desktop.backendRequest('getConfig', {})`);
    const data = res?.result?.data ?? res?.result ?? null;
    return data?.videoCaptureByHost ? data : null;
  }, 45_000);
  const persisted = cfg2?.videoCaptureByHost?.['127.0.0.1'];
  if (persisted?.mode !== 're-download' || persisted?.fillGaps !== true) {
    problems.push(
      `videoCaptureByHost did not persist across restart: ${JSON.stringify(persisted)}`
    );
  } else notes.push('videoCaptureByHost persisted across restart');
  chrome2.ws.close();
} catch (error) {
  problems.push(
    `harness error: ${String(error)}${electron ? `; stderr=${electron.getStderr().slice(-300)}` : ''}`
  );
} finally {
  if (electron) electron.child.kill('SIGKILL');
  server.close();
  await sleep(400);
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(JSON.stringify({ problems, notes }, null, 2));
process.exit(problems.length === 0 ? 0 : 1);
