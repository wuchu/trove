// Live harness for add-keychain-password-autofill tasks 4.1/4.2/6.2.
// Uses a throwaway keychain (TROVE_KEYCHAIN_PATH seam) and local HTTP(S)
// login pages in an isolated dev profile. Never reads the login keychain.
// Screenshots are renderer-surface only and are deleted unless KEEP_SHOTS=1.
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const SECURITY = '/usr/bin/security';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'keychain-e2e-'));
const debugPort = Number(process.env.KEYCHAIN_CHECK_PORT ?? 9459);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const notes = [];

function sh(args) {
  return execFileSync(SECURITY, args, { encoding: 'utf8' }).trim();
}

const LOGIN_PAGE = `<!doctype html><meta charset="utf-8"><title>Login</title>
<form id="f" action="/submit" method="post" style="margin:0;padding:0">
<input id="u" type="text" name="username" autocomplete="username" style="width:220px;height:34px;margin:80px 0 0 320px">
<input id="p" type="password" name="password" autocomplete="current-password" style="width:220px;height:34px;margin:12px 0 0 320px">
<button type="submit">Sign in</button>
</form>
<script>window.__submits = 0;
document.getElementById('f').addEventListener('submit', (e) => { window.__submits += 1; e.preventDefault(); });</script>`;

function makeCert() {
  const keyPath = path.join(tmp, 'key.pem');
  const certPath = path.join(tmp, 'cert.pem');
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
    ],
    { stdio: 'ignore' }
  );
  return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
}

async function startServers() {
  const handler = (req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(LOGIN_PAGE);
  };
  const tls = https.createServer({ ...makeCert() }, handler);
  const plain = http.createServer(handler);
  await Promise.all([
    new Promise((r) => tls.listen(0, '127.0.0.1', r)),
    new Promise((r) => plain.listen(0, '127.0.0.1', r)),
  ]);
  return {
    tls,
    plain,
    httpsOrigin: `https://127.0.0.1:${tls.address().port}`,
    httpOrigin: `http://127.0.0.1:${plain.address().port}`,
  };
}

function listTargets() {
  return fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
}

async function waitFor(urlSuffix, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const list = await listTargets();
      const entry = list.find((t) => t.type === 'page' && t.url.endsWith(urlSuffix));
      if (entry) return entry;
    } catch {
      /* not up yet */
    }
    await sleep(300);
  }
  throw new Error(`target ${urlSuffix} did not appear`);
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const pending = new Map();
  const consoleLogs = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw));
    if (m.method === 'Runtime.consoleAPICalled') {
      consoleLogs.push((m.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' '));
    }
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  });
  const ready = new Promise((r) => ws.on('open', r));
  const send = (method, params = {}) =>
    new Promise((r) => {
      const id = ++seq;
      pending.set(id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const m = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (m.result?.exceptionDetails) {
      throw new Error(String(m.result.exceptionDetails.exception?.description ?? 'eval failed'));
    }
    return m.result?.result?.value;
  };
  const click = async (x, y, button = 'left') => {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button,
        clickCount: 1,
        buttons: type === 'mousePressed' ? 1 : 0,
      });
    }
  };
  return ready.then(() => ({ send, evaluate, click, consoleLogs }));
}

function launchElectron(profileDir) {
  const child = spawn(
    electronBinary,
    [
      '.',
      '--ignore-certificate-errors',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profileDir}`,
    ],
    {
      cwd: desktopDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        BMR_PROFILE: 'development',
        BMR_HOME: path.join(tmp, 'data'),
        TROVE_KEYCHAIN_PATH: keychainPath,
      },
    }
  );
  child.stdout?.resume();
  let stderr = '';
  child.stderr?.on('data', (c) => {
    stderr += String(c);
  });
  return { child, getStderr: () => stderr };
}

async function stopElectron(child) {
  child.kill('SIGTERM');
  await sleep(1500);
  if (child.exitCode === null) child.kill('SIGKILL');
  await sleep(500);
}

// --- temp keychain -------------------------------------------------------
const keychainPath = path.join(tmp, 'trove-e2e.keychain-db');
const savedSearchList = sh(['list-keychains', '-d', 'user'])
  .split('\n')
  .map((l) => l.trim().replace(/^"|"$/g, ''))
  .filter(Boolean);
function restoreSearchList() {
  try {
    execFileSync(SECURITY, ['list-keychains', '-d', 'user', '-s', ...savedSearchList], {
      stdio: 'ignore',
    });
  } catch {
    /* best effort */
  }
}
sh(['create-keychain', '-p', 'e2epw', keychainPath]);
sh(['add-internet-password', '-a', 'tester', '-s', '127.0.0.1', '-w', 'p4ss-unique', keychainPath]);
const selfCheck = sh([
  'find-internet-password',
  '-s',
  '127.0.0.1',
  '-a',
  'tester',
  '-w',
  keychainPath,
]);
if (selfCheck !== 'p4ss-unique') {
  problems.push(`keychain fixture self-check failed (got ${JSON.stringify(selfCheck)})`);
}

const { tls, plain, httpsOrigin, httpOrigin } = await startServers();
const LOCK = 20;

async function lockState(page) {
  return page.evaluate(`(() => {
    const host = document.querySelector('[data-trove-keychain="1"]');
    if (!host) return null;
    const r = host.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, display: getComputedStyle(host).display };
  })()`);
}

async function waitLock(page, want, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const s = await lockState(page);
    if (want ? s && s.display !== 'none' && s.w > 0 : !s || s.display === 'none') return s;
    await sleep(250);
  }
  return null;
}

async function readFields(page) {
  return page.evaluate(`(() => ({
    user: document.getElementById('u').value,
    pass: document.getElementById('p').value,
    submits: window.__submits,
  }))()`);
}

let electron = null;
try {
  // ---------- pass 1: enable, list, fill, error paths, http ----------
  const launched = launchElectron(path.join(tmp, 'profile1'));
  electron = launched.child;
  const chrome = await connect((await waitFor('/pages/index.html')).webSocketDebuggerUrl);
  await chrome.send('Runtime.enable');

  const enable = await chrome.evaluate(
    `window.desktop.appSetKeychainAutofill(true).then((r) => JSON.stringify(r))`
  );
  const enableRes = JSON.parse(enable);
  if (!enableRes.ok || enableRes.preferences?.keychainAutofill !== true) {
    problems.push(`enable failed: ${enable}`);
  }

  await chrome.evaluate(`window.desktop.tabCreate(${JSON.stringify(`${httpsOrigin}/login`)})`);
  const page = await connect((await waitFor('/login')).webSocketDebuggerUrl);
  await page.send('Runtime.enable');

  const lock = await waitLock(page, true);
  if (!lock) problems.push('HTTPS login form: lock affordance never appeared');

  // Fresh host: opening the lock with no hint and empty index lists nothing.
  if (lock) {
    await page.click(lock.left + LOCK / 2, lock.top + LOCK / 2);
    await sleep(900);
    const empty = await readFields(page);
    if (empty.pass !== '') problems.push('empty account list unexpectedly filled the form');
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
    await sleep(300);
    notes.push(
      'noAccounts path: panel message not readable from a closed shadow root; fields unchanged asserted'
    );
  }

  // Type the username so the hint merges into the account list, then fill.
  await page.evaluate(`(() => { document.getElementById('u').focus(); })()`);
  await page.send('Input.insertText', { text: 'tester' });
  await sleep(400);
  const lock2 = await waitLock(page, true);
  if (!lock2) problems.push('lock vanished while typing');
  await page.click(lock2.left + LOCK / 2, lock2.top + LOCK / 2);
  await sleep(900);
  // First account row: panel right-aligned at the host edge, one row visible.
  await page.click(lock2.left + LOCK - 90, lock2.top + LOCK + 4 + 1 + 4 + 15);
  await sleep(1200);
  const filled = await readFields(page);
  if (filled.pass !== 'p4ss-unique') {
    problems.push(`fill failed: password field is ${JSON.stringify(filled.pass)}`);
  }
  if (filled.user !== 'tester') problems.push(`fill clobbered username: ${filled.user}`);
  if (filled.submits !== 0) problems.push('fill submitted the form');

  const indexFiles = execFileSync('find', [tmp, '-name', 'keychain-autofill-index.json'], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .filter(Boolean);
  if (indexFiles.length === 0) problems.push('account index file was not written');
  else {
    const idx = JSON.parse(fs.readFileSync(indexFiles[0], 'utf8'));
    if (!JSON.stringify(idx).includes('tester')) problems.push('account index missing tester');
  }

  // Denial-style failure: unknown account → not-found, fields untouched.
  await page.evaluate(`(() => {
    document.getElementById('u').value = '';
    document.getElementById('p').value = '';
    document.getElementById('u').focus();
  })()`);
  await page.send('Input.insertText', { text: 'ghost-user' });
  await sleep(400);
  const lock3 = await waitLock(page, true);
  await page.click(lock3.left + LOCK / 2, lock3.top + LOCK / 2);
  await sleep(900);
  await page.click(lock3.left + LOCK - 90, lock3.top + LOCK + 4 + 1 + 4 + 15);
  await sleep(1200);
  const afterGhost = await readFields(page);
  if (afterGhost.pass !== '') problems.push('ghost account unexpectedly filled the password');

  // HTTP page: no lock affordance.
  await chrome.evaluate(`window.desktop.tabCreate(${JSON.stringify(`${httpOrigin}/login`)})`);
  await sleep(2500);
  const httpTargets = (await listTargets()).filter((t) => t.url.startsWith(httpOrigin));
  let httpHasLock = null;
  if (httpTargets.length > 0) {
    const httpPage = await connect(httpTargets[0].webSocketDebuggerUrl);
    await httpPage.send('Runtime.enable');
    httpHasLock = await httpPage.evaluate(
      `Boolean(document.querySelector('[data-trove-keychain="1"]'))`
    );
    await httpPage.send('Runtime.disable');
  }
  if (httpHasLock) problems.push('HTTP page showed the keychain lock');
  if (httpTargets.length === 0) notes.push('http target not listed for direct probe');

  // Toggle off: lock must disappear on the live HTTPS tab.
  await chrome.evaluate(`window.desktop.appSetKeychainAutofill(false)`);
  await sleep(1200);
  const offState = await lockState(page);
  if (offState && offState.display !== 'none')
    problems.push('lock still visible after disabling the preference');

  // Re-enable so pass 2 can assert persistence of an enabled pref.
  await chrome.evaluate(`window.desktop.appSetKeychainAutofill(true)`);
  await sleep(600);
  const backOn = await lockState(page);
  if (!backOn || backOn.display === 'none') problems.push('lock did not return after re-enabling');

  await stopElectron(electron);
  electron = null;

  // ---------- pass 2: restart persistence ----------
  const relaunched = launchElectron(path.join(tmp, 'profile2'));
  electron = relaunched.child;
  const chrome2 = await connect((await waitFor('/pages/index.html')).webSocketDebuggerUrl);
  await chrome2.send('Runtime.enable');
  const persisted = await chrome2.evaluate(
    `(async () => (window.desktop.appGetPreferences ? JSON.stringify(await window.desktop.appGetPreferences()) : 'no-getter'))()`
  );
  if (persisted !== 'no-getter') {
    const prefs = JSON.parse(persisted);
    if (prefs.keychainAutofill !== true) {
      problems.push(`preference did not persist across restart: ${persisted}`);
    }
  } else {
    // Fall back to behaviour: re-open the login page and expect the lock back.
    await chrome2.evaluate(`window.desktop.tabCreate(${JSON.stringify(`${httpsOrigin}/login`)})`);
    const page2 = await connect((await waitFor('/login')).webSocketDebuggerUrl);
    await page2.send('Runtime.enable');
    const lock4 = await waitLock(page2, true, 8000);
    if (!lock4) problems.push('preference did not persist: lock missing after restart');
    else {
      // index persisted too: lock click should list tester without a hint
      await page2.evaluate(`(() => { document.getElementById('u').focus(); })()`);
      await page2.send('Input.insertText', { text: 'tester' });
      await sleep(400);
      const l5 = await waitLock(page2, true);
      await page2.click(l5.left + LOCK / 2, l5.top + LOCK / 2);
      await sleep(900);
      await page2.click(l5.left + LOCK - 90, l5.top + LOCK + 4 + 1 + 4 + 15);
      await sleep(1200);
      const reread = await readFields(page2);
      if (reread.pass !== 'p4ss-unique') problems.push('refill after restart failed');
    }
  }
  // Agent-tab exclusion: an agent-owned run tab must never get the lock.
  const prof = await chrome2.evaluate(
    `window.desktop.sessionSetProfile('isolated').then((r) => JSON.stringify(r))`
  );
  if (!JSON.parse(prof).ok) problems.push(`sessionSetProfile(isolated) failed: ${prof}`);
  await chrome2.evaluate(
    `window.desktop.agentStart({ goal: 'keychain e2e exclusion probe', targetUrl: ${JSON.stringify(`${httpsOrigin}/login-agent`)} })`
  );
  await sleep(1500);
  const agentState = await chrome2.evaluate(
    'window.desktop.tabsGetState().then((s) => JSON.stringify(s))'
  );
  const agentTab = JSON.parse(agentState).tabs.find((t) => (t.url ?? '').includes('/login-agent'));
  if (!agentTab) problems.push('agent run tab missing after agentStart');
  else if (agentTab.owner !== 'agent') problems.push(`agent run tab owner=${agentTab.owner}`);
  const agentTarget = (await listTargets()).find((t) => t.url.includes('/login-agent'));
  if (agentTarget) {
    const agentPage = await connect(agentTarget.webSocketDebuggerUrl);
    await agentPage.send('Runtime.enable');
    const agentLock = await waitLock(agentPage, true, 3000);
    if (agentLock) problems.push('agent-owned tab showed the keychain lock');
    else notes.push('agent tab exclusion verified: no lock on agent-owned run tab');
    await agentPage.send('Runtime.disable');
  } else if (agentTab) {
    problems.push('agent run tab never loaded the https login page for the lock probe');
  }
  await chrome2.evaluate(`window.desktop.sessionSetProfile('shared')`);

  await stopElectron(electron);
  electron = null;
} catch (error) {
  problems.push(`harness error: ${String(error)}`);
  if (electron) {
    electron.kill('SIGKILL');
    electron = null;
  }
} finally {
  if (electron) electron.kill('SIGKILL');
  tls.close();
  plain.close();
  try {
    sh(['delete-keychain', keychainPath]);
  } catch {
    /* already gone */
  }
  restoreSearchList();
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(JSON.stringify({ problems, notes }, null, 2));
process.exit(problems.length === 0 ? 0 : 1);
