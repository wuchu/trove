const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BaseWindow, WebContentsView, session, protocol } = require('electron');

const MODE = process.env.TROVE_CHECK_MODE === 'dev' ? 'dev' : 'prod';
const DEV_URL = process.env.TROVE_CHECK_DEV_URL || '';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'trove',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

const { registerTroveProtocol } = require(path.join(__dirname, '..', 'dist', 'trove-protocol.js'));

function writeFixtureUiDir() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'trove-protocol-'));
  fs.mkdirSync(path.join(root, 'pages'), { recursive: true });
  fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'pages', 'library.html'),
    `<!doctype html><title>Fixture Library</title>
<link rel="stylesheet" href="./assets/app.css">
<body><div id="fixture">loading</div><script type="module" src="./assets/app.js"></script></body>`
  );
  fs.writeFileSync(
    path.join(root, 'assets', 'app.js'),
    `document.getElementById('fixture').textContent = 'asset-ok';`
  );
  fs.writeFileSync(path.join(root, 'assets', 'app.css'), `#fixture { color: rgb(1, 2, 3); }`);
  return root;
}

function waitFor(predicate, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const tick = () => {
      if (predicate()) return resolve(true);
      if (Date.now() > deadline) return resolve(false);
      setTimeout(tick, 100);
    };
    tick();
  });
}

async function loadInternal(view, url, timeoutMs = 15000) {
  const loaded = new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'timeout' }), timeoutMs);
    view.webContents.once('did-finish-load', () => {
      clearTimeout(timer);
      resolve({ ok: true });
    });
    view.webContents.once('did-fail-load', (_event, code, description) => {
      clearTimeout(timer);
      resolve({ ok: false, error: `${code} ${description}` });
    });
  });
  view.webContents.loadURL(url).catch(() => undefined);
  return loaded;
}

function log(message) {
  process.stdout.write(`[trove-check] ${message}\n`);
}

app.whenReady().then(async () => {
  const result = { mode: MODE, ok: false, steps: [] };
  const watchdog = setTimeout(() => {
    log('watchdog timeout');
    console.log(JSON.stringify({ ...result, error: 'watchdog' }, null, 2));
    app.exit(1);
  }, 40000);
  let fixtureDir = null;
  let win = null;

  try {
    log('ready');
    const partition = `persist:trove-check-${MODE}-${Date.now()}`;
    const ses = session.fromPartition(partition);
    fixtureDir = MODE === 'prod' ? writeFixtureUiDir() : null;
    registerTroveProtocol(ses.protocol, {
      uiDir: fixtureDir || path.join(__dirname, '..', 'renderer', 'ui'),
      devServerUrl: MODE === 'dev' ? DEV_URL : null,
    });

    log('protocol registered');
    win = new BaseWindow({ show: false, width: 900, height: 640 });
    const view = new WebContentsView({
      webPreferences: {
        partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.contentView.addChildView(view);
    view.setBounds({ x: 0, y: 0, width: 900, height: 640 });

    const consoleLines = [];
    view.webContents.on('console-message', (_event, _level, message) => {
      consoleLines.push(message);
    });

    log('loading trove://library/');
    const library = await loadInternal(view, 'trove://library/');
    log(`library load: ${JSON.stringify(library)}`);
    result.steps.push({ step: 'load-library', ...library });
    const state = await view.webContents.executeJavaScript(`(() => ({
      origin: location.origin,
      title: document.title,
      body: document.body ? document.body.textContent.trim() : '',
      rootChildren: document.getElementById('root') ? document.getElementById('root').children.length : -1,
      fixture: document.getElementById('fixture') ? document.getElementById('fixture').textContent : null,
      color: document.getElementById('fixture') ? getComputedStyle(document.getElementById('fixture')).color : null,
    }))()`);
    result.steps.push({ step: 'library-state', ...state });

    const libraryOk =
      library.ok &&
      state.origin === 'trove://library' &&
      (MODE === 'prod'
        ? state.fixture === 'asset-ok' && state.color === 'rgb(1, 2, 3)'
        : // The real UI mounts without the app preload; module execution is
          // proven by the page applying its localized title.
          state.title === '媒体库' || state.rootChildren > 0);

    let startPageOk = true;
    if (MODE === 'dev') {
      // Give the HMR client a moment to connect and log its status.
      await waitFor(() => consoleLines.some((line) => line.includes('[vite] connected.')), 8000);
      result.steps.push({
        step: 'vite-hmr',
        connected: consoleLines.some((line) => line.includes('[vite] connected.')),
        console: consoleLines.slice(-10),
      });

      const startPage = await loadInternal(view, 'trove://start/');
      const startState = startPage.ok
        ? await view.webContents.executeJavaScript(`(() => ({
            brand: document.querySelector('.start-brand')?.textContent ?? '',
            shortcuts: document.querySelectorAll('.start-shortcut').length,
          }))()`)
        : { brand: '', shortcuts: 0 };
      startPageOk = startPage.ok && startState.brand === 'Trove' && startState.shortcuts === 4;
      result.steps.push({ step: 'start-page', ...startPage, ...startState });
    }

    log('loading not-found');
    const missing = await loadInternal(view, 'trove://does-not-exist/');
    const missingBody = missing.ok
      ? await view.webContents.executeJavaScript('document.body.textContent')
      : '';
    result.steps.push({
      step: 'not-found',
      ...missing,
      hasStartLink: missingBody.includes('start page'),
    });

    result.ok =
      libraryOk &&
      startPageOk &&
      missing.ok &&
      missingBody.includes('start page') &&
      (MODE !== 'dev' || result.steps.some((s) => s.step === 'vite-hmr' && s.connected));
  } catch (error) {
    result.error = String(error);
  } finally {
    clearTimeout(watchdog);
    if (win && !win.isDestroyed()) win.destroy();
    if (fixtureDir) fs.rmSync(fixtureDir, { recursive: true, force: true });
    console.log(JSON.stringify(result, null, 2));
    app.exit(result.ok ? 0 : 1);
  }
});
