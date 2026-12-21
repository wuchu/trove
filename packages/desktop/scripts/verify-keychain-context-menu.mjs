// Live harness for add-keychain-password-autofill tasks 4.1/4.2 (native menu).
// Opens the native context menu over the password field via CG right-click,
// falling back to the accessibility AXShowMenu action on the AXSecureTextField
// (same native NSMenu pipeline; used where synthetic mouse events are dropped),
// then drives the menu through System Events AX: fill path selects the account
// and asserts the fields; cancel path dismisses with Escape and asserts no
// change. Isolated dev profile + throwaway keychain via TROVE_KEYCHAIN_PATH.
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const SECURITY = '/usr/bin/security';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'keychain-menu-'));
const debugPort = Number(process.env.KEYCHAIN_CHECK_PORT ?? 9460);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const notes = [];

const sh = (args) => execFileSync(SECURITY, args, { encoding: 'utf8' }).trim();
const jxa = (source) =>
  execFileSync('osascript', ['-l', 'JavaScript', '-e', source], { encoding: 'utf8' }).trim();

const LOGIN_PAGE = `<!doctype html><meta charset="utf-8"><title>Login</title>
<form id="f" action="/submit" method="post">
<input id="u" type="text" autocomplete="username" style="width:220px;height:34px;margin:80px 0 0 320px">
<input id="p" type="password" autocomplete="current-password" style="width:220px;height:34px;margin:12px 0 0 320px">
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

const tls = https.createServer(makeCert(), (req, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(LOGIN_PAGE);
});
await new Promise((r) => tls.listen(0, '127.0.0.1', r));
const origin = `https://127.0.0.1:${tls.address().port}`;

const keychainPath = path.join(tmp, 'trove-menu.keychain-db');
const savedSearchList = sh(['list-keychains', '-d', 'user'])
  .split('\n')
  .map((l) => l.trim().replace(/^"|"$/g, ''))
  .filter(Boolean);
sh(['create-keychain', '-p', 'menupw', keychainPath]);
sh(['add-internet-password', '-a', 'tester', '-s', '127.0.0.1', '-w', 'menu-p4ss', keychainPath]);

async function waitFor(urlMatch, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const list = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
      const entry = list.find((t) => t.type === 'page' && urlMatch(t.url));
      if (entry) return entry;
    } catch {
      /* not up yet */
    }
    await sleep(300);
  }
  throw new Error(`target ${urlMatch} did not appear`);
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const pending = new Map();
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw));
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
    if (m.result?.exceptionDetails)
      throw new Error(String(m.result.exceptionDetails.exception?.description ?? 'eval failed'));
    return m.result?.result?.value;
  };
  return ready.then(() => ({ ws, send, evaluate }));
}

const child = spawn(
  electronBinary,
  [
    '.',
    '--ignore-certificate-errors',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${path.join(tmp, 'profile')}`,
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

try {
  const chrome = await connect(
    (await waitFor((u) => u.endsWith('/pages/index.html'))).webSocketDebuggerUrl
  );
  await sleep(1500);
  const preflight = JSON.parse(
    jxa(`
    var se = Application('System Events');
    var procs = se.processes();
    var found = false;
    for (var q = 0; q < procs.length; q++) {
      try {
        if (Number(procs[q].unixId()) === ${child.pid} && procs[q].windows().length > 0) { found = true; break; }
      } catch (e) {}
    }
    JSON.stringify({ ok: found });
  `)
  );
  if (!preflight.ok) {
    problems.push(
      'preflight: no windowed app process — display is likely locked; native menu paths cannot run'
    );
    throw new Error('display-locked preflight failed');
  }
  await chrome.send('Runtime.enable');
  const enable = await chrome.evaluate(
    `window.desktop.appSetKeychainAutofill(true).then((r) => JSON.stringify(r))`
  );
  if (!JSON.parse(enable).ok) problems.push(`enable failed: ${enable}`);

  await chrome.evaluate(`window.desktop.tabCreate(${JSON.stringify(`${origin}/login`)})`);
  const page = await connect((await waitFor((u) => u.includes('/login'))).webSocketDebuggerUrl);
  await page.send('Runtime.enable');
  await sleep(800);
  await page.evaluate(`(() => { document.getElementById('u').focus(); })()`);
  await page.send('Input.insertText', { text: 'tester' });
  await sleep(400);

  const rect = JSON.parse(
    await page.evaluate(`JSON.stringify(document.getElementById('p').getBoundingClientRect())`)
  );
  const screen = await page.evaluate('({ sx: screenX, sy: screenY, dpr: devicePixelRatio })');
  notes.push(
    `page screen=${JSON.stringify(screen)} rect=${JSON.stringify({ w: rect.width, h: rect.height })}`
  );
  // Global point of the password field: AX window origin + content offset
  // (frameless-style hidden titlebar: content top-left == frame top-left,
  // page view starts at TOOLBAR_HEIGHT = 44 + 52) + CDP viewport rect.
  const winPos = JSON.parse(
    jxa(`
    var se = Application('System Events');
    var proc = null;
    var procs = se.processes();
    for (var q = 0; q < procs.length; q++) {
      try { if (Number(procs[q].unixId()) === ${child.pid}) { proc = procs[q]; break; } } catch (e) {}
    }
    if (!proc) JSON.stringify({ err: 'harness pid not visible to AX' });
    else {
      var wins = proc.windows();
      if (wins.length === 0) JSON.stringify({ err: 'harness pid has no windows' });
      else { var p = wins[0].position(); JSON.stringify({ x: p[0], y: p[1], wins: wins.length }); }
    }
  `)
  );
  if (winPos.err) {
    problems.push(`window origin via AX failed: ${winPos.err} (display locked?)`);
    throw new Error(`aborting native menu pass: ${winPos.err}`);
  }
  // CDP page screenX/screenY is already the page view's global origin in
  // points (verified equal to the AX window position in this frameless app),
  // so field global = screen origin + viewport rect — no content-offset math.
  const px = screen.sx + rect.x + rect.width / 2;
  const py = screen.sy + rect.y + rect.height / 2;
  notes.push(
    `field center: ${JSON.stringify({ px, py })} via page screen ${JSON.stringify(screen)}`
  );

  const menuProbe = () =>
    jxa(`
    var se = Application('System Events');
    var proc = null;
    var procs = se.processes();
    for (var q = 0; q < procs.length; q++) {
      try { if (Number(procs[q].unixId()) === ${child.pid}) { proc = procs[q]; break; } } catch (e) {}
    }
    if (!proc) 'null';
    else {
      var found = null;
      for (var b = 0; b < proc.menuBars().length && !found; b++) {
        var items;
        try { items = proc.menuBars()[b].menuBarItems(); } catch (e) { continue; }
        for (var i = 0; i < items.length && !found; i++) {
          try {
            var sub = items[i].menus[0].menuItems();
            for (var k = 0; k < sub.length; k++) {
              var nm = '';
              try { nm = sub[k].name(); } catch (e) {}
              if (nm.indexOf('填充登录') >= 0 || nm.toLowerCase().indexOf('fill') >= 0) { found = [b, i, k, nm]; break; }
            }
          } catch (e) {}
        }
      }
      JSON.stringify(found);
    }
  `);

  const cdpRightClick = async () => {
    await page.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
      button: 'right',
      clickCount: 1,
      buttons: 2,
    });
    await page.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
      button: 'right',
      clickCount: 1,
      buttons: 0,
    });
  };

  // Chromium builds its macOS accessibility tree lazily, only after an
  // assistive-tech client sets AXEnhancedUserInterface on the app element.
  const enableWebAX = () => {
    execFileSync(
      'osascript',
      [
        '-e',
        `tell application "System Events"
        tell (first process whose unix id is ${child.pid})
          try
            set value of attribute "AXEnhancedUserInterface" to true
          end try
        end tell
      end tell`,
      ],
      { stdio: 'ignore' }
    );
  };
  enableWebAX();

  const axShowMenu = () =>
    jxa(`
    var se = Application('System Events');
    var procs = se.processes();
    var proc = null;
    for (var q = 0; q < procs.length; q++) {
      try { if (Number(procs[q].unixId()) === ${child.pid}) { proc = procs[q]; break; } } catch (e) {}
    }
    if (!proc) JSON.stringify({ err: 'no harness process' });
    else {
      proc.frontmost = true;
      var found = null;
      var nodes = 0;
      var walk = function (el, depth) {
        if (found || depth > 14 || nodes > 4000) return;
        var els;
        try { els = el.uiElements(); } catch (e) { return; }
        for (var i = 0; i < els.length && !found; i++) {
          nodes += 1;
          var e = els[i];
          var sub = '';
          try { sub = String(e.subrole()); } catch (err) {}
          if (sub === 'AXSecureTextField') { found = e; break; }
          walk(e, depth + 1);
        }
      };
      var wins = proc.windows();
      for (var w = 0; w < wins.length && !found; w++) walk(wins[w], 0);
      if (!found) JSON.stringify({ err: 'no AXSecureTextField in tree (nodes=' + nodes + ')' });
      else {
        var ok = false;
        try { found.actions['AXShowMenu'].perform(); ok = true; } catch (e) {}
        JSON.stringify({ ok: ok });
      }
    }
  `);

  const rightClickField = async () => {
    cgRightClick(px, py);
    const deadline = Date.now() + 2500;
    while (Date.now() < deadline) {
      if (menuProbe() !== 'null') return 'cg';
      await sleep(250);
    }
    notes.push('CG right-click showed no menu; trying native AXShowMenu on the secure field');
    // Chromium exposes its web AX tree only after an AT client activates it and
    // builds it asynchronously, so poll (probe + menu check) for ~20s.
    const axDeadline = Date.now() + 20000;
    let axErr = 'unknown';
    while (Date.now() < axDeadline) {
      enableWebAX();
      const res = JSON.parse(axShowMenu());
      if (res.ok) {
        notes.push(
          `post-AXShowMenu state: ${jxa(`
          var se = Application('System Events');
          var procs = se.processes();
          var proc = null;
          for (var q = 0; q < procs.length; q++) {
            try { if (Number(procs[q].unixId()) === ${child.pid}) { proc = procs[q]; break; } } catch (e) {}
          }
          var r = { wins: [], bars: [], topMenus: [] };
          try {
            var ms = proc.menus();
            for (var m = 0; m < ms.length; m++) {
              var mi = [];
              try {
                var sub = ms[m].menuItems();
                for (var j = 0; j < Math.min(sub.length, 14); j++) {
                  try { mi.push(String(sub[j].name())); } catch (e) { mi.push('?'); }
                }
              } catch (e) {}
              r.topMenus.push([m, mi]);
            }
          } catch (e) { r.menusErr = String(e); }
          try {
            var ws = proc.windows();
            for (var w = 0; w < ws.length; w++) {
              var role = '', sub = '', nm = '';
              try { role = String(ws[w].role()); } catch (e) {}
              try { sub = String(ws[w].subrole()); } catch (e) {}
              try { nm = String(ws[w].name()); } catch (e) {}
              r.wins.push([nm, role, sub]);
            }
          } catch (e) { r.winsErr = String(e); }
          try {
            var mb = proc.menuBars();
            for (var b = 0; b < mb.length; b++) {
              var its = mb[b].menuBarItems();
              var n = [];
              for (var i = 0; i < its.length; i++) { try { n.push(String(its[i].name())); } catch (e) { n.push('?'); } }
              r.bars.push([b, its.length, n.slice(0, 8)]);
            }
          } catch (e) { r.barsErr = String(e); }
          JSON.stringify(r);
        `)}`
        );
        const menuDeadline = Date.now() + 3000;
        while (Date.now() < menuDeadline) {
          if (menuProbe() !== 'null') return 'axshowmenu';
          await sleep(250);
        }
      }
      axErr = res.err ?? 'AXShowMenu performed but no menu appeared';
      await sleep(1000);
    }
    notes.push(`AX route failed: ${axErr}; falling back to CDP page right-click`);
    await cdpRightClick();
    const deadline2 = Date.now() + 2500;
    while (Date.now() < deadline2) {
      if (menuProbe() !== 'null') return 'cdp';
      await sleep(250);
    }
    return null;
  };
  const cgRightClick = (x, y) => {
    execFileSync(
      'osascript',
      [
        '-l',
        'JavaScript',
        '-e',
        `
      ObjC.import('CoreGraphics');
      ObjC.import('Foundation');
      var p = $.CGPointMake(${x}, ${y});
      var mv = $.CGEventCreateMouseEvent($.kCGNullDirectEvent, $.kCGMouseMoved, p, 0);
      $.CGEventPost($.kCGHIDEventTap, mv);
      var down = $.CGEventCreateMouseEvent($.kCGNullDirectEvent, $.kCGRightMousePressed, p, 1);
      $.CGEventPost($.kCGHIDEventTap, down);
      $.NSThread.sleepForTimeInterval(0.15);
      var up = $.CGEventCreateMouseEvent($.kCGNullDirectEvent, $.kCGRightMouseReleased, p, 1);
      $.CGEventPost($.kCGHIDEventTap, up);
      'clicked';
    `,
      ],
      { encoding: 'utf8' }
    );
    return 0;
  };

  // --- fill path: right-click → menu → 填充登录 → tester ---
  jxa(`
    var se = Application('System Events');
    var proc = (function () { var ps = se.processes(); for (var z = 0; z < ps.length; z++) { try { if (Number(ps[z].unixId()) === ${child.pid}) return ps[z]; } catch (e) {} } return null; })();
    proc.frontmost = true;
    try { proc.windows[0].actions['AXRaise'].perform(); } catch (e) {}
    'raised';
  `);
  await sleep(600);
  notes.push(
    `window pos/size: ${jxa(`
    var se = Application('System Events');
    var procs = se.processes();
    var proc = null;
    for (var q = 0; q < procs.length; q++) {
      try {
        if (Number(procs[q].unixId()) === ${child.pid}) { proc = procs[q]; break; }
      } catch (e) {}
    }
    if (!proc) { JSON.stringify({ err: 'no harness process' }); }
    var ws = proc.windows();
    var info = [];
    for (var i = 0; i < ws.length; i++) {
      try { info.push({ i: i, t: String(ws[i].name()), p: ws[i].position(), s: ws[i].size() }); } catch (e) { info.push({ i: i, err: String(e) }); }
    }
    JSON.stringify({ count: ws.length, info: info });
  `)}`
  );
  await page.evaluate(
    `(() => { window.__ctx = 0; document.addEventListener('contextmenu', () => { window.__ctx += 1; }); })()`
  );
  const how = await rightClickField();
  if (!how) problems.push('no context menu with fill entry appeared after CG or CDP right-click');
  else notes.push(`context menu opened via ${how} right-click`);
  notes.push(`contextmenu fired on page: ${await page.evaluate('window.__ctx')}`);
  notes.push(
    `bars after click: ${jxa(`
    var se = Application('System Events');
    var proc = (function () { var ps = se.processes(); for (var z = 0; z < ps.length; z++) { try { if (Number(ps[z].unixId()) === ${child.pid}) return ps[z]; } catch (e) {} } return null; })();
    var out = [];
    for (var b = 0; b < proc.menuBars().length; b++) {
      try {
        var its = proc.menuBars()[b].menuBarItems();
        var names = [];
        for (var i = 0; i < Math.min(its.length, 14); i++) {
          try { names.push(its[i].name()); } catch (e) { names.push('?'); }
        }
        out.push([b, names]);
      } catch (e) { out.push([b, 'err']); }
    }
    JSON.stringify(out);
  `)}`
  );
  const menuDump = jxa(`
    var se = Application('System Events');
    var proc = (function () { var ps = se.processes(); for (var z = 0; z < ps.length; z++) { try { if (Number(ps[z].unixId()) === ${child.pid}) return ps[z]; } catch (e) {} } return null; })();
    var out = [];
    for (var b = 0; b < proc.menuBars().length; b++) {
      var bar = proc.menuBars()[b];
      try {
        var items = bar.menuBarItems();
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          var title = '';
          try { title = it.name(); } catch (e) {}
          out.push([b, i, title]);
        }
      } catch (e) {}
    }
    JSON.stringify(out);
  `);
  notes.push(`menu bars/items: ${menuDump}`);

  notes.push(
    `bar1 dump: ${jxa(`
    var se = Application('System Events');
    var proc = (function () { var ps = se.processes(); for (var z = 0; z < ps.length; z++) { try { if (Number(ps[z].unixId()) === ${child.pid}) return ps[z]; } catch (e) {} } return null; })();
    var out = [];
    try {
      var bar = proc.menuBars()[1];
      var roots = bar.menuBarItems();
      for (var i = 0; i < roots.length; i++) {
        var entry = { i: i, name: String(roots[i].name()), role: String(roots[i].role()), menus: 0, items: [] };
        try { entry.menus = roots[i].menus().length; } catch (e) { entry.err = String(e); }
        try {
          var m = roots[i].menus[0].menuItems();
          for (var k = 0; k < Math.min(m.length, 12); k++) {
            try { entry.items.push(m[k].name()); } catch (e) { entry.items.push('?'); }
          }
        } catch (e) {}
        out.push(entry);
      }
    } catch (e) { out.push({ fatal: String(e) }); }
    JSON.stringify(out);
  `)}`
  );
  const fillLabel = how ? menuProbe() : 'null';
  notes.push(`fill item: ${fillLabel}`);
  if (how && fillLabel === 'null') {
    problems.push('context menu did not contain the keychain fill entry');
  } else if (fillLabel !== 'null') {
    const [b, i, k] = JSON.parse(fillLabel);
    const submenuDump = jxa(`
      var se = Application('System Events');
      var proc = (function () { var ps = se.processes(); for (var z = 0; z < ps.length; z++) { try { if (Number(ps[z].unixId()) === ${child.pid}) return ps[z]; } catch (e) {} } return null; })();
      var parent = proc.menuBars()[${b}].menuBarItems()[${i}].menus[0].menuItems()[${k}];
      parent.actions['AXPress'].perform();
      delay(0.4);
      var subs = parent.menus[0].menuItems();
      var names = [];
      for (var j = 0; j < subs.length; j++) { try { names.push(subs[j].name()); } catch (e) { names.push('?'); } }
      JSON.stringify(names);
    `);
    notes.push(`submenu accounts: ${submenuDump}`);
    jxa(`
      var se = Application('System Events');
      var proc = (function () { var ps = se.processes(); for (var z = 0; z < ps.length; z++) { try { if (Number(ps[z].unixId()) === ${child.pid}) return ps[z]; } catch (e) {} } return null; })();
      var first = proc.menuBars()[${b}].menuBarItems()[${i}].menus[0].menuItems()[${k}].menus[0].menuItems()[0];
      first.actions['AXPress'].perform();
    `);
    await sleep(1500);
    const filled = JSON.parse(
      await page.evaluate(
        `JSON.stringify({u: document.getElementById('u').value, p: document.getElementById('p').value, s: window.__submits})`
      )
    );
    if (filled.p !== 'menu-p4ss') problems.push(`menu fill failed: ${JSON.stringify(filled)}`);
    if (filled.s !== 0) problems.push('menu fill submitted the form');
  }

  // --- cancel path: right-click → dismiss with Escape → fields unchanged ---
  await page.evaluate(
    `(() => { document.getElementById('u').value=''; document.getElementById('p').value=''; })()`
  );
  await rightClickField();
  await sleep(300);
  execFileSync('osascript', ['-e', 'tell application "System Events" to key code 53'], {
    stdio: 'ignore',
  });
  await sleep(800);
  const afterCancel = JSON.parse(
    await page.evaluate(
      `JSON.stringify({u: document.getElementById('u').value, p: document.getElementById('p').value})`
    )
  );
  if (afterCancel.p !== '')
    problems.push(`cancel path filled anyway: ${JSON.stringify(afterCancel)}`);
  notes.push(`cancel path: menu dismissed, fields ${JSON.stringify(afterCancel)}`);
} catch (error) {
  problems.push(`harness error: ${String(error)}; stderr=${stderr.slice(-300)}`);
} finally {
  child.kill('SIGTERM');
  await sleep(1500);
  if (child.exitCode === null) child.kill('SIGKILL');
  tls.close();
  try {
    sh(['delete-keychain', keychainPath]);
  } catch {
    /* gone */
  }
  execFileSync(SECURITY, ['list-keychains', '-d', 'user', '-s', ...savedSearchList], {
    stdio: 'ignore',
  });
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(JSON.stringify({ problems, notes }, null, 2));
process.exit(problems.length === 0 ? 0 : 1);
