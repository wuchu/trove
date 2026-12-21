// Live harness for chrome-surface-and-load-progress tasks 3.1/3.2.
// Launches an isolated dev-profile Electron (temp BMR_HOME), verifies tab-chip
// and capsule styling across themes and glass variants, then samples the
// address load-progress across fast/slow/redirect/failed/internal/editing runs.
// Screenshots are renderer-surface only and are deleted unless KEEP_SHOTS=1.
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptsDir, '..');
const require = createRequire(import.meta.url);
const electronBinary = require('electron');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-surface-'));
const debugPort = Number(process.env.CHROME_CHECK_PORT ?? 9455);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makeCert() {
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
  return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
}

function startServer() {
  const { key, cert } = makeCert();
  const page = (title) =>
    `<!doctype html><meta charset="utf-8"><title>${title}</title><h1>${title}</h1>`;
  const server = https.createServer({ key, cert }, (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/fast')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(page('fast page'));
    } else if (url.startsWith('/slow')) {
      // Commit immediately, keep the document parsing for ~2s so the
      // intermediate checkpoints (0.55 → 0.75 → 0.92) are spread over time.
      res.writeHead(200, { 'content-type': 'text/html' });
      res.write('<!doctype html><meta charset="utf-8"><title>slow page</title><h1>slow</h1>');
      setTimeout(() => res.end('</html>'), 2200);
    } else if (url.startsWith('/redirect1')) {
      res.writeHead(302, { location: '/redirect2' });
      res.end();
    } else if (url.startsWith('/redirect2')) {
      setTimeout(() => {
        res.writeHead(302, { location: '/fast?via=redirect' });
        res.end();
      }, 250);
    } else {
      res.writeHead(404);
      res.end('nope');
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, origin: `https://127.0.0.1:${address?.port ?? 0}` });
    });
  });
}

async function listTargets() {
  return fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
}

async function waitForChrome(timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const list = await listTargets();
      const entry = list.find((t) => t.type === 'page' && t.url.endsWith('/pages/index.html'));
      if (entry) return entry;
    } catch {
      /* not up yet */
    }
    await sleep(300);
  }
  throw new Error('chrome target did not appear');
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const pending = new Map();
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw));
    const resolve = pending.get(m.id);
    if (resolve) {
      pending.delete(m.id);
      resolve(m);
    }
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
  return ready.then(() => ({ ws, send, evaluate, sessionId: undefined }));
}

async function shot(page, file) {
  const m = await page.send('Page.captureScreenshot', { format: 'png' });
  if (m.result?.data) fs.writeFileSync(file, Buffer.from(m.result.data, 'base64'));
}

const STYLE_PROBE = `(() => {
  const active = document.querySelector('.tab.active');
  const inactive = document.querySelector('.tab:not(.active)');
  const field = document.querySelector('.address-field');
  const input = field?.querySelector('input');
  const rootStyle = getComputedStyle(document.documentElement);
  const activeCs = active ? getComputedStyle(active) : null;
  const inactiveCs = inactive ? getComputedStyle(inactive) : null;
  const fieldCs = field ? getComputedStyle(field) : null;
  input?.focus();
  const inputCs = input ? getComputedStyle(input) : null;
  const focusedFieldCs = field ? getComputedStyle(field) : null;
  const capsuleRingFocused = (focusedFieldCs?.boxShadow ?? 'none') !== 'none'
    || focusedFieldCs?.outlineStyle !== 'none';
  input?.blur();
  return {
    tokens: {
      band: rootStyle.getPropertyValue('--chrome-band-surface').trim(),
      ink: rootStyle.getPropertyValue('--chrome-band-ink').trim(),
      rest: rootStyle.getPropertyValue('--tab-rest-surface').trim(),
    },
    active: activeCs && {
      bg: activeCs.backgroundColor,
      color: activeCs.color,
      text: active.querySelector('.tab-title, .tab-label')?.textContent ?? null,
    },
    inactive: inactiveCs && { bg: inactiveCs.backgroundColor, color: inactiveCs.color },
    capsule: fieldCs && {
      borderStyle: fieldCs.borderStyle,
      borderWidth: fieldCs.borderWidth,
      radius: fieldCs.borderTopLeftRadius,
      ringFocused: capsuleRingFocused,
      inputOutline: inputCs?.outlineStyle,
    },
  };
})()`;

async function setTheme(page, mode) {
  await page.evaluate(
    `(() => {
      localStorage.setItem('desktop-console-theme', ${JSON.stringify(mode)});
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'desktop-console-theme',
        newValue: ${JSON.stringify(mode)},
      }));
      return window.desktop.setTheme({ mode: ${JSON.stringify(mode)}, resolved: ${JSON.stringify(mode)} });
    })()`
  );
  await sleep(700);
}

const PROGRESS_SAMPLER = `(() => {
  const el = document.querySelector('.address-progress');
  if (!el) return null;
  const cs = getComputedStyle(el);
  return {
    phase: el.className
      .replace('address-progress', '')
      .trim()
      .replace(/^is-/, ''),
    value: parseFloat(el.style.getPropertyValue('--address-progress')) || 0,
    opacity: cs.opacity,
    pointerEvents: cs.pointerEvents,
  };
})()`;

async function watchProgress(page, ms) {
  const samples = [];
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    samples.push(await page.evaluate(PROGRESS_SAMPLER));
    await sleep(90);
  }
  return samples;
}

function analyze(samples) {
  const values = samples.filter(Boolean);
  const seen = values.map((v) => v.value);
  const regressions = [];
  let peak = 0;
  for (const v of values) {
    if (v.phase !== 'hidden' && v.value < peak - 0.12) {
      regressions.push({ from: Math.round(peak * 100) / 100, to: v.value, phase: v.phase });
    }
    peak = Math.max(peak, v.value);
    if (v.phase === 'hidden') peak = 0;
  }
  const phases = new Set(values.map((v) => v.phase));
  const peNone = values.every((v) => v.pointerEvents === 'none');
  const final = values.at(-1);
  const settled = final.phase === 'hidden' || Number(final.opacity) === 0 || final.value === 0;
  const showedBar = seen.some((v) => v >= 0.3);
  return {
    showedBar,
    reachedCompleting: phases.has('completing') || phases.has('fading'),
    regressions,
    peNone,
    settled,
    max: Math.max(...seen, 0),
  };
}

async function openTab(page, url) {
  await page.evaluate(`window.desktop.tabCreate(${JSON.stringify(url)})`);
}

async function runVariant({ env, withProgress, origin, results }) {
  const profile = path.join(
    tmp,
    `profile-${env.BMR_GLASS_STYLE ?? env.BMR_DISABLE_GLASS ?? 'glass'}`
  );
  const child = spawn(
    electronBinary,
    [
      '.',
      '--ignore-certificate-errors',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
    ],
    {
      cwd: desktopDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, BMR_PROFILE: 'development', BMR_HOME: path.join(tmp, 'data'), ...env },
    }
  );
  child.stdout?.resume();
  let stderr = '';
  child.stderr?.on('data', (c) => {
    stderr += String(c);
  });
  const label = env.BMR_DISABLE_GLASS
    ? 'fallback(opaque)'
    : env.BMR_GLASS_STYLE === 'regular'
      ? 'glass-regular'
      : 'glass-clear';
  try {
    let target;
    try {
      target = await waitForChrome();
    } catch (error) {
      throw new Error(`${String(error)}; stderr=${stderr.slice(-500) || '(empty)'}`);
    }
    const page = await connect(target.webSocketDebuggerUrl);
    await page.send('Runtime.enable');
    await page.send('Page.enable');

    await openTab(page, `${origin}/fast`);
    await sleep(1200);
    await openTab(page, `${origin}/fast?second=1`);
    await sleep(800);

    const variant = { label, themes: {} };
    for (const mode of ['dark', 'light']) {
      await setTheme(page, mode);
      variant.themes[mode] = await page.evaluate(STYLE_PROBE);
      await shot(page, path.join(tmp, `chrome-${label}-${mode}.png`));
    }
    results.styleChecks.push(variant);

    if (withProgress) {
      await setTheme(page, 'dark');
      const runs = {};
      // (a) fast page
      let watcher = watchProgress(page, 2500);
      await openTab(page, `${origin}/fast?a=${Date.now()}`);
      runs.fast = analyze(await watcher);
      // (b) slow page
      watcher = watchProgress(page, 4600);
      await openTab(page, `${origin}/slow?s=${Date.now()}`);
      runs.slow = analyze(await watcher);
      // (c) redirect chain — one continuous bar expected
      watcher = watchProgress(page, 3000);
      await openTab(page, `${origin}/redirect1?r=${Date.now()}`);
      runs.redirect = analyze(await watcher);
      // (d) failed navigation (closed port)
      watcher = watchProgress(page, 3000);
      await openTab(page, 'http://127.0.0.1:1/nope');
      runs.failed = analyze(await watcher);
      // (e) internal trove page
      watcher = watchProgress(page, 2500);
      await openTab(page, 'trove://library/');
      runs.internal = analyze(await watcher);
      // (f) editing the address mid-load
      {
        const watcher2 = watchProgress(page, 4600);
        await openTab(page, `${origin}/slow?e=${Date.now()}`);
        await sleep(500);
        await page.evaluate(`(() => {
          const input = document.querySelector('.address-field input');
          input?.focus();
        })()`);
        await page.send('Input.insertText', { text: 'partial-draft' });
        const draft = await page.evaluate(
          `document.querySelector('.address-field input')?.value ?? ''`
        );
        runs.editing = { ...analyze(await watcher2), draftKept: draft.includes('partial-draft') };
        await page.evaluate(`(() => {
          const input = document.querySelector('.address-field input');
          if (input) { input.blur(); }
        })()`);
      }
      results.progressRuns = runs;
      await shot(page, path.join(tmp, `progress-final.png`));
    }
    child.kill('SIGTERM');
    await sleep(1500);
    if (child.exitCode === null) child.kill('SIGKILL');
    if (/FATAL|Error:/.test(stderr) && !/killed/.test(stderr)) {
      results.stderrNotes.push(`${label}: ${stderr.slice(0, 300)}`);
    }
  } catch (error) {
    results.errors.push(`${label}: ${String(error)}`);
    child.kill('SIGKILL');
    await sleep(500);
  }
}

function judge(results) {
  const problems = [];
  for (const variant of results.styleChecks) {
    for (const [mode, probe] of Object.entries(variant.themes)) {
      const where = `${variant.label}/${mode}`;
      if (!probe.active || !probe.inactive) {
        problems.push(`${where}: missing active or inactive tab chip`);
        continue;
      }
      if (probe.active.bg === probe.inactive.bg) {
        problems.push(`${where}: active and inactive chips render the same background`);
      }
      if (probe.capsule.borderStyle !== 'none' && probe.capsule.borderWidth !== '0px') {
        problems.push(`${where}: capsule shows a border (${probe.capsule.borderStyle})`);
      }
      if (probe.capsule.ringFocused) {
        problems.push(`${where}: focused capsule shows a border or focus ring`);
      }
      if (!probe.tokens.band || !probe.tokens.rest) {
        problems.push(`${where}: chrome band tokens are empty`);
      }
    }
  }
  const runs = results.progressRuns ?? {};
  for (const [name, r] of Object.entries(runs)) {
    if (!r.showedBar) problems.push(`progress/${name}: bar never reached a visible extent`);
    if (!r.reachedCompleting) problems.push(`progress/${name}: never entered completing/fading`);
    if (r.regressions.length > 0)
      problems.push(
        `progress/${name}: ${r.regressions.length} visible rewinds ${JSON.stringify(r.regressions.slice(0, 6))}`
      );
    if (!r.peNone) problems.push(`progress/${name}: layer intercepts pointer input`);
    if (!r.settled) problems.push(`progress/${name}: stale partial bar at rest`);
  }
  if (runs.editing && !runs.editing.draftKept) {
    problems.push('progress/editing: draft was overwritten mid-load');
  }
  return problems;
}

const { server, origin } = await startServer();
const results = { styleChecks: [], progressRuns: null, errors: [], stderrNotes: [] };
try {
  await runVariant({ env: {}, withProgress: true, origin, results });
  await runVariant({ env: { BMR_GLASS_STYLE: 'regular' }, withProgress: false, origin, results });
  await runVariant({ env: { BMR_DISABLE_GLASS: '1' }, withProgress: false, origin, results });
} finally {
  server.close();
}

const problems = judge(results);
console.log(JSON.stringify({ origin, results, problems }, null, 2));
console.log(`screenshots in ${tmp}`);
if (!process.env.KEEP_SHOTS) {
  for (const f of fs.readdirSync(tmp).filter((n) => n.endsWith('.png'))) {
    fs.rmSync(path.join(tmp, f));
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(problems.length === 0 && results.errors.length === 0 ? 0 : 1);
