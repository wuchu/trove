import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptDir, '..');
const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tab-strip-live-'));
const profile = path.join(tmp, 'profile');
const debugPort = 9452;
const inspectPort = 9453;

const ICON_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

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

const PAGES = {
  '/icon': `<!doctype html><title>Icon Fixture</title><link rel="icon" href="/icon.png"><body>icon</body>`,
  '/plain': `<!doctype html><title>Plain Fixture</title><body>plain</body>`,
  '/slow': `<!doctype html><title>Slow Fixture</title><link rel="icon" href="/icon.png"><body>slow</body>`,
  '/audio': `<!doctype html><title>Audio Fixture</title><body><script>
    window.__startAudio = () => {
      const ctx = new AudioContext();
      return ctx.resume().then(() => {
        const osc = ctx.createOscillator();
        osc.connect(ctx.destination);
        osc.start();
        return ctx.state;
      });
    };
  </script></body>`,
};

const server = https.createServer(
  { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
  (req, res) => {
    const url = new URL(req.url ?? '/', 'https://127.0.0.1');
    if (url.pathname === '/icon.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(ICON_PNG);
      return;
    }
    const page = PAGES[url.pathname];
    if (page) {
      const send = () => {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(page);
      };
      if (url.pathname === '/slow') setTimeout(send, 2500);
      else send();
      return;
    }
    res.writeHead(404).end('not found');
  }
);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `https://127.0.0.1:${server.address().port}`;

const httpServer = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/plain') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(PAGES['/plain']);
    return;
  }
  res.writeHead(404).end('not found');
});
await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
const httpOrigin = `http://127.0.0.1:${httpServer.address().port}`;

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
const result = { ok: false };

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

async function waitForChrome() {
  return waitFor(async () => {
    const list = await targets().catch(() => []);
    return list.some((entry) => entry.url.endsWith('/pages/index.html'));
  }, 30_000);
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

const tabsState = (chrome) => chrome.evaluate('window.desktop.tabsGetState()');

try {
  if (!(await waitForChrome())) throw new Error('chrome target did not appear');
  const chromeTarget = (await targets()).find((entry) => entry.url.endsWith('/pages/index.html'));
  const chrome = await connect(chromeTarget.webSocketDebuggerUrl);

  result.fieldsPresent = await waitFor(() =>
    chrome.evaluate(`(() => {
      const state = window.desktop.tabsGetState();
      return typeof state?.then === 'function';
    })()`)
  );

  const empty = await chrome.evaluate('window.desktop.tabsGetState()');
  result.initial = {
    tabs: empty.tabs.length,
    fields: empty.tabs.every((tab) =>
      ['faviconUrl', 'audible', 'muted', 'secure', 'pendingUrl'].every((key) => key in tab)
    ),
  };

  const singleTab = await waitForValue(() =>
    chrome.evaluate(
      `document.querySelectorAll('#tab-list .tab').length > 0
        ? Math.round(document.querySelector('#tab-list .tab').getBoundingClientRect().width)
        : null`
    )
  );
  result.singleTabWidth = singleTab;

  await chrome.evaluate(`window.desktop.tabCreate('${origin}/icon')`);
  const iconId = (await tabsState(chrome)).activeTabId;
  const iconLoaded = await waitFor(async () => {
    const state = await tabsState(chrome);
    return state.tabs.some((tab) => tab.id === iconId && tab.faviconUrl === `${origin}/icon.png`);
  });
  const iconState = (await tabsState(chrome)).tabs.find((tab) => tab.id === iconId);
  const iconDataUrl = await waitForValue(() =>
    chrome.evaluate(
      `document.querySelector('.tab.active img.tab-favicon')?.getAttribute('src')?.slice(0, 22) ?? null`
    )
  );
  result.icon = {
    loaded: iconLoaded,
    title: iconState?.title,
    secure: iconState?.secure,
    faviconUrl: iconState?.faviconUrl,
    renderedDataUrl: iconDataUrl,
  };

  await chrome.evaluate(`window.desktop.tabCreate('${origin}/plain')`);
  await sleep(800);
  result.plain = await chrome.evaluate(`(() => {
    const tab = document.querySelector('.tab.active');
    const tile = tab?.querySelector('.tab-tile');
    return {
      tile: tile?.textContent ?? null,
      hasFaviconImg: Boolean(tab?.querySelector('img.tab-favicon')),
      hued: Boolean(tile?.getAttribute('style')?.includes('--tab-tile-hue')),
    };
  })()`);

  await chrome.evaluate(`window.desktop.tabCreate('${httpOrigin}/plain')`);
  await sleep(800);
  result.insecure = await chrome.evaluate(`(() => {
    const tab = document.querySelector('.tab.active');
    return {
      marker: Boolean(tab?.querySelector('.tab-identity.is-insecure')),
      faviconImg: Boolean(tab?.querySelector('img.tab-favicon')),
    };
  })()`);

  await chrome.evaluate(`void window.desktop.tabCreate('${origin}/slow')`);
  result.slow = await waitForValue(async () => {
    const loading = (await tabsState(chrome)).tabs.find(
      (tab) => tab.loading && tab.pendingUrl?.endsWith('/slow')
    );
    if (!loading) return null;
    const spinner = await chrome.evaluate(
      `Boolean(document.querySelector('.tab.active .tab-identity.is-loading'))`
    );
    return { spinner, pendingUrl: loading.pendingUrl };
  }, 5000);
  result.slow = result.slow ?? { spinner: false, pendingUrl: null };
  await waitFor(async () => !(await tabsState(chrome)).tabs.some((tab) => tab.loading), 8000);

  await chrome.evaluate(`window.desktop.tabCreate('${origin}/audio')`);
  const audioId = (await tabsState(chrome)).activeTabId;
  await waitForValue(() =>
    chrome.evaluate(`document.querySelectorAll('#tab-list .tab').length === 6 ? 6 : null`)
  );
  result.widthsSix = await chrome.evaluate(`(() => {
    const list = document.querySelector('#tab-list');
    const widths = Array.from(list.querySelectorAll('.tab')).map(
      (el) => Math.round(el.getBoundingClientRect().width)
    );
    return {
      count: widths.length,
      min: Math.min(...widths),
      max: Math.max(...widths),
      scrolls: list.scrollWidth > list.clientWidth,
    };
  })()`);
  const audioTarget = await waitForValue(async () => {
    const list = await targets();
    return list.find((entry) => entry.url.endsWith('/audio'));
  }, 10_000);
  const audioPage = await connect(audioTarget.webSocketDebuggerUrl);
  await audioPage.evaluate('window.__startAudio()', { userGesture: true });
  const audible = await waitFor(async () => {
    const state = await tabsState(chrome);
    return state.tabs.some((tab) => tab.id === audioId && tab.audible);
  });

  await chrome.evaluate(`window.desktop.tabActivate('${iconId}', true)`);
  await sleep(300);
  const beforeMute = await tabsState(chrome);
  await chrome.evaluate(`window.desktop.tabSetMuted('${audioId}', true)`);
  await sleep(300);
  const afterMute = await tabsState(chrome);
  const muteDom = await chrome.evaluate(`(() => {
    const tab = document.querySelector('[data-tab-id="${audioId}"]');
    return {
      control: Boolean(tab?.querySelector('.tab-audio')),
      muted: Boolean(tab?.querySelector('.tab-audio.is-muted')),
    };
  })()`);
  await chrome.evaluate(`document.querySelector('[data-tab-id="${audioId}"] .tab-audio')?.click()`);
  await sleep(500);
  const afterUnmute = await tabsState(chrome);
  result.audio = {
    audible,
    beforeActive: beforeMute.activeTabId,
    afterMuteActive: afterMute.activeTabId,
    muted: afterMute.tabs.find((tab) => tab.id === audioId)?.muted ?? null,
    dom: muteDom,
    unmuted: afterUnmute.tabs.find((tab) => tab.id === audioId)?.muted ?? null,
    unmuteKeptActive: afterUnmute.activeTabId === beforeMute.activeTabId,
  };

  await chrome.evaluate(
    `Promise.all(Array.from({ length: 15 }, () => window.desktop.tabCreate()))`
  );
  await waitForValue(() =>
    chrome.evaluate(`document.querySelectorAll('#tab-list .tab').length === 20 ? 20 : null`)
  );
  await sleep(400);
  result.widths = await chrome.evaluate(`(() => {
    const list = document.querySelector('#tab-list');
    const widths = Array.from(list.querySelectorAll('.tab')).map(
      (el) => Math.round(el.getBoundingClientRect().width)
    );
    const first = list.querySelector('.tab');
    const style = getComputedStyle(first);
    return {
      count: widths.length,
      min: Math.min(...widths),
      max: Math.max(...widths),
      scrolls: list.scrollWidth > list.clientWidth,
      animationName: style.animationName,
      transitions: style.transitionProperty,
    };
  })()`);

  await chrome.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  result.reducedMotion = await chrome.evaluate(`(() => {
    const first = document.querySelector('#tab-list .tab');
    const dot = document.querySelector('.tab-capture-dot');
    return {
      animationName: getComputedStyle(first).animationName,
      dotAnimation: dot ? getComputedStyle(dot).animationName : null,
    };
  })()`);
  await chrome.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });

  const glassState = await chrome.evaluate('window.desktop.getGlass()');
  const glassProbe = await chrome.evaluate(`(() => {
    const band = document.querySelector('#titleband');
    return {
      bodyClass: document.body.classList.contains('window-glass'),
      titleband: band ? getComputedStyle(band).backgroundColor : null,
    };
  })()`);
  await chrome.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
  });
  const reducedBand = await chrome.evaluate(
    `document.querySelector('#titleband') ? getComputedStyle(document.querySelector('#titleband')).backgroundColor : null`
  );
  await chrome.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }],
  });
  result.glass = {
    active: glassState?.active ?? null,
    bodyClass: glassProbe.bodyClass,
    opaqueBandDiffers: glassProbe.titleband !== reducedBand,
  };

  const beforeKey = (await tabsState(chrome)).tabs.length;
  const keyEvent = {
    modifiers: 4,
    key: 'w',
    code: 'KeyW',
    windowsVirtualKeyCode: 87,
    nativeVirtualKeyCode: 13,
  };
  await chrome.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...keyEvent });
  await chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', ...keyEvent });
  await sleep(700);
  result.cdpKeyReachesMenu = (await tabsState(chrome)).tabs.length !== beforeKey;

  // Drive the real application menu in the main process: this exercises the
  // bound actions end-to-end (close tab, reopen, jump, new tab) even though
  // CDP-injected keys do not reach the native accelerator table.
  const inspectTarget = await waitForValue(async () =>
    fetch(`http://127.0.0.1:${inspectPort}/json/list`)
      .then((response) => response.json())
      .then((list) => list[0] ?? null)
      .catch(() => null)
  );
  const mainProcess = await connect(inspectTarget.webSocketDebuggerUrl);
  const clickMenu = (accelerator) =>
    mainProcess.evaluate(`(() => {
      const req =
        typeof require === 'function'
          ? require
          : process.mainModule.require.bind(process.mainModule);
      const { Menu } = req('electron');
      const flat = [];
      const walk = (items) => items.forEach((item) => {
        flat.push(item);
        if (item.submenu) walk(item.submenu.items);
      });
      walk(Menu.getApplicationMenu().items);
      const item = flat.find((entry) => entry.accelerator === ${JSON.stringify(accelerator)});
      if (!item) return false;
      item.click();
      return true;
    })()`);

  const beforeClose = await tabsState(chrome);
  await chrome.evaluate(`window.desktop.tabActivate('${iconId}', true)`);
  await sleep(300);
  const closedLive = await clickMenu('CmdOrCtrl+W');
  await sleep(700);
  const afterClose = await tabsState(chrome);
  result.menuActions = {
    closedLive,
    closeRemovedOne: afterClose.tabs.length === beforeClose.tabs.length - 1,
    closeClosedActiveTab: !afterClose.tabs.some((tab) => tab.id === iconId),
    windowStillAlive: afterClose.tabs.length > 0,
  };

  const reopenedLive = await clickMenu('CmdOrCtrl+Shift+T');
  await sleep(900);
  const afterReopen = await tabsState(chrome);
  result.menuActions.reopenedLive = reopenedLive;
  result.menuActions.reopenedIconTab = afterReopen.tabs.some((tab) => tab.url === `${origin}/icon`);

  const jumpTarget = afterReopen.tabs[2]?.id ?? null;
  const jumped = await clickMenu('CmdOrCtrl+3');
  await sleep(500);
  const afterJump = await tabsState(chrome);
  result.menuActions.jump = {
    jumped,
    target: jumpTarget,
    active: afterJump.activeTabId,
  };

  const newTabLive = await clickMenu('CmdOrCtrl+T');
  await sleep(700);
  const afterNew = await tabsState(chrome);
  result.menuActions.newTab = {
    fired: newTabLive,
    added: afterNew.tabs.length === afterJump.tabs.length + 1,
  };

  result.contextMenu = await chrome.evaluate(`window.desktop.tabContextMenu('${iconId}', 40, 40)`);

  result.windowAlive = await chrome.evaluate('1+1');
  result.ok =
    result.fieldsPresent === true &&
    result.initial.fields === true &&
    result.singleTabWidth === 230 &&
    result.icon.loaded === true &&
    result.icon.title === 'Icon Fixture' &&
    result.icon.secure === true &&
    result.icon.renderedDataUrl === 'data:image/png;base64,' &&
    result.plain.tile === '1' &&
    result.plain.hued === true &&
    result.insecure.marker === true &&
    result.insecure.faviconImg === false &&
    result.slow.spinner === true &&
    typeof result.slow.pendingUrl === 'string' &&
    result.slow.pendingUrl.endsWith('/slow') &&
    result.audio.audible === true &&
    result.audio.afterMuteActive === result.audio.beforeActive &&
    result.audio.muted === true &&
    result.audio.dom.control === true &&
    result.audio.dom.muted === true &&
    result.audio.unmuted === false &&
    result.audio.unmuteKeptActive === true &&
    result.widthsSix.count === 6 &&
    result.widthsSix.min > 96 &&
    result.widthsSix.max <= 230 &&
    result.widthsSix.scrolls === false &&
    result.widths.count === 21 &&
    result.widths.min >= 95 &&
    result.widths.max <= 231 &&
    result.widths.scrolls === true &&
    result.widths.animationName === 'tab-enter' &&
    result.widths.transitions.includes('background-color') &&
    result.reducedMotion.animationName === 'none' &&
    result.glass.bodyClass === (result.glass.active === true) &&
    (result.glass.active !== true || result.glass.opaqueBandDiffers === true) &&
    result.menuActions.closedLive === true &&
    result.menuActions.closeRemovedOne === true &&
    result.menuActions.closeClosedActiveTab === true &&
    result.menuActions.windowStillAlive === true &&
    result.menuActions.reopenedLive === true &&
    result.menuActions.reopenedIconTab === true &&
    result.menuActions.jump.jumped === true &&
    result.menuActions.jump.active === result.menuActions.jump.target &&
    result.menuActions.newTab.fired === true &&
    result.menuActions.newTab.added === true &&
    result.contextMenu.ok === true &&
    result.windowAlive === 2;

  chrome.ws.close();
  audioPage.ws.close();
} catch (error) {
  result.error = String(error);
  result.stderr = stderr.slice(-3000);
} finally {
  child.kill('SIGTERM');
  await sleep(800);
  try {
    child.kill('SIGKILL');
  } catch {
    // Already gone.
  }
  server.close();
  httpServer.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
