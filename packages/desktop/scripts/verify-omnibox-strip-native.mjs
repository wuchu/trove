// Live harness for polish-native-omnibox-strip task 6.3: the real-input
// matrix on the native strip (hover, press feedback, release inside/outside,
// quick typing, reopen during fade, window drag, resize, Escape, keyboard
// accept). Uses CoreGraphics HID events + per-window screencapture pixels so
// view stacking and app-region behaviour are exercised exactly like a mouse.
// Fades/rapid-update scenarios are recorded as notes (deviation log); pointer,
// follow, and accept semantics are hard assertions.
// NOTE: in native-strip mode omniboxSnapshot().visible/bounds describe the
// WebContents overlay fallback, which stays detached — visibility is therefore
// tracked through snapshot suggestion rows + panel pixels at the geometry
// re-derived from the #address DOM rect (chrome view fills the content view).
// Isolated dev profile + temp BMR_HOME; screenshot is app-window-only, deleted
// unless KEEP_SHOTS=1. Requires an UNLOCKED display (preflight aborts early).
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const electronBinary = require('electron');
let ffmpeg = null;
try {
  ffmpeg = require('ffmpeg-static');
} catch {
  /* format check falls back */
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'omnibox-strip-'));
const debugPort = Number(process.env.OMNIBOX_STRIP_PORT ?? 9461);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const notes = [];

const jxa = (source) =>
  execFileSync('osascript', ['-l', 'JavaScript', '-e', source], { encoding: 'utf8' }).trim();

async function waitFor(match, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const list = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
      const entry = list.find((t) => t.type === 'page' && match(t.url));
      if (entry) return entry;
    } catch {
      /* not up yet */
    }
    await sleep(300);
  }
  throw new Error('target did not appear');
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
  const send = (method, params = {}) =>
    new Promise((r) => {
      const id = ++seq;
      pending.set(id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
  return ready.then(() => ({ ws, evaluate, send }));
}

function cg(source) {
  execFileSync(
    'osascript',
    ['-l', 'JavaScript', '-e', `ObjC.import('CoreGraphics');ObjC.import('Foundation');${source}`],
    { encoding: 'utf8' }
  );
}
const cgMove = (x, y) =>
  cg(
    `var p=$.CGPointMake(${x},${y});$.CGEventPost($.kCGHIDEventTap,$.CGEventCreateMouseEvent($.kCGNullDirectEvent,$.kCGMouseMoved,p,0));'m'`
  );
const cgLeft = (x, y, type) =>
  cg(
    `var p=$.CGPointMake(${x},${y});$.CGEventPost($.kCGHIDEventTap,$.CGEventCreateMouseEvent($.kCGNullDirectEvent,$.${type},p,1));${type.includes('Pressed') ? '$.NSThread.sleepForTimeInterval(0.12);' : ''}'c'`
  );

function windowNumberFor(pid) {
  return Number(
    jxa(`
      ObjC.import('CoreGraphics');
      var list = $.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID);
      var out = 0;
      for (var i = 0; i < list.count; i++) {
        var w = list.objectAtIndex(i);
        var owner = Number(w.objectForKey($.kCGWindowOwnerPID));
        var layer = Number(w.objectForKey($.kCGWindowLayer));
        var num = Number(w.objectForKey($.kCGWindowNumber));
        if (owner === ${pid} && layer === 0 && num > out) out = num;
      }
      String(out);
    `)
  );
}

// System Events geometry + scripting for the app window (position/size/keys).
const se = (body) => `var se = Application('System Events');
  var procs = se.processes();
  var proc = null;
  for (var q = 0; q < procs.length; q++) {
    try { if (procs[q].windows().length > 0 && /Electron|Trove/i.test(String(procs[q].name()))) { proc = procs[q]; break; } } catch (e) {}
  }
  if (!proc) { JSON.stringify({ err: 'no windowed app (display locked?)' }); }
  else { var win = proc.windows[0];
${body}
  }`;
function winBox() {
  return JSON.parse(
    jxa(
      se(
        `var p = win.position(); var s = win.size(); JSON.stringify({ x: p[0], y: p[1], w: s[0], h: s[1] });`
      )
    )
  );
}
function winRaiseFront() {
  jxa(se(`proc.frontmost = true; try { win.actions['AXRaise'].perform(); } catch (e) {} 'up';`));
}
function keystroke(text) {
  jxa(
    se(
      `proc.frontmost = true; se.wait({ timeout: 0.1 }); se.keystroke(${JSON.stringify(text)}); JSON.stringify({ ok: true });`
    )
  );
}
function keyCodes(codes) {
  jxa(
    se(
      `proc.frontmost = true; ${codes.map((c) => `se.keyCode(${c});`).join('')} JSON.stringify({ ok: true });`
    )
  );
}
function winSetSize(w, h) {
  jxa(se(`win.size = [${w}, ${h}]; delay(0.3); 'resized';`));
}

let shotCounter = 0;
let shotScale = 1;
function takeShot() {
  const file = path.join(tmp, `shot-${(shotCounter += 1)}.png`);
  execFileSync('screencapture', ['-x', '-o', `-l${winNumber}`, file]);
  const meta = execFileSync('sips', ['-g', 'pixelWidth', file], { encoding: 'utf8' });
  const px = Number(meta.match(/pixelWidth:\s*(\d+)/)?.[1] ?? 0);
  if (px > 0) shotScale = px / box.w;
  return file;
}
function sample(file, x, y) {
  if (!ffmpeg) return null;
  const sx = Math.max(0, Math.round(x * shotScale));
  const sy = Math.max(0, Math.round(y * shotScale));
  const buf = execFileSync(
    ffmpeg,
    [
      '-v',
      'error',
      '-i',
      file,
      '-vf',
      `crop=5:5:${sx}:${sy}`,
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-',
    ],
    { maxBuffer: 1 << 20 }
  );
  let r = 0;
  let g = 0;
  let b = 0;
  const n = Math.floor(buf.length / 3);
  for (let i = 0; i < n; i += 1) {
    r += buf[i * 3];
    g += buf[i * 3 + 1];
    b += buf[i * 3 + 2];
  }
  return n
    ? {
        r: Math.round(r / n),
        g: Math.round(g / n),
        b: Math.round(b / n),
        lum: Math.round((r + g + b) / (3 * n)),
      }
    : null;
}

const child = spawn(
  electronBinary,
  ['.', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${path.join(tmp, 'profile')}`],
  {
    cwd: desktopDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BMR_PROFILE: 'development', BMR_HOME: path.join(tmp, 'data') },
  }
);
child.stdout?.resume();
let stderr = '';
child.stderr?.on('data', (c) => {
  stderr += String(c);
});

let winNumber = 0;
let box = null;
try {
  const shell = await connect(
    (await waitFor((u) => u.endsWith('/pages/index.html'))).webSocketDebuggerUrl
  );
  await sleep(1200);
  box = winBox();
  if (box.err) {
    problems.push(`preflight: ${box.err}`);
    throw new Error('display locked or app window missing');
  }
  winNumber = windowNumberFor(child.pid);
  if (!winNumber) throw new Error('could not resolve CGWindow number for app pid');
  notes.push(`win=${JSON.stringify(box)} cgWindow=${winNumber}`);
  winRaiseFront();
  await sleep(400);

  const addrRect = async () =>
    JSON.parse(
      await shell.evaluate(
        `(() => { const el = document.getElementById('address'); const r = el.getBoundingClientRect(); return JSON.stringify({ x: r.left, y: r.top, width: r.width, height: r.height }); })()`
      )
    );
  const stripRect = async () => {
    const snap = await shell.evaluate(
      `window.desktop.omniboxSnapshot().then((s) => JSON.stringify(s))`
    );
    const s = JSON.parse(snap);
    if (!s?.ok) return null;
    const r = await addrRect();
    // Mirror syncNativeOmnibox: panel at round(rect.y+height), 42pt rows, 4pt inset.
    const x = box.x + Math.round(r.x);
    const y = box.y + Math.round(r.y + r.height);
    return {
      snap: s,
      rows: s.suggestions?.length ?? 0,
      left: x,
      top: y,
      rowY: (i) => y + 4 + i * 42 + 21,
      sampleX: x + 12,
    };
  };
  const focusAddress = async () => {
    const r = await addrRect();
    const at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    cgMove(box.x + at.x, box.y + at.y);
    await sleep(120);
    cgLeft(box.x + at.x, box.y + at.y, 'kCGLeftMousePressed');
    cgLeft(box.x + at.x, box.y + at.y, 'kCGLeftMouseReleased');
    await sleep(300);
  };
  const openStrip = async (text) => {
    await focusAddress();
    keystroke(text);
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const rect = await stripRect();
      if (rect && rect.rows >= 2) return rect;
      await sleep(200);
    }
    const rect = await stripRect();
    problems.push(
      `strip did not open with suggestions: ${JSON.stringify({ rows: rect?.rows ?? -1, query: rect?.snap?.query })}`
    );
    return rect;
  };

  // --- hover highlight on/off ---
  let rect = await openStrip('example.com');
  if (!rect) throw new Error('aborting: strip never usable');
  await sleep(300);
  let shot = takeShot();
  const baseLum = sample(shot, rect.sampleX, rect.rowY(1))?.lum ?? -1;
  cgMove(rect.sampleX, rect.rowY(1));
  await sleep(350);
  shot = takeShot();
  const hoverLum = sample(shot, rect.sampleX, rect.rowY(1))?.lum ?? -1;
  cgMove(box.x + box.w - 30, box.y + 12);
  await sleep(350);
  shot = takeShot();
  const offLum = sample(shot, rect.sampleX, rect.rowY(1))?.lum ?? -1;
  notes.push(`hover lum base=${baseLum} hover=${hoverLum} off=${offLum}`);
  if (!(hoverLum > baseLum + 4))
    problems.push(`hover did not brighten row (base ${baseLum}, hover ${hoverLum})`);
  if (!(Math.abs(offLum - baseLum) <= 6))
    problems.push(`hover highlight not cleared when pointer left (${offLum} vs base ${baseLum})`);

  // --- hover must not steal keyboard focus ---
  cgMove(rect.sampleX, rect.rowY(1));
  await sleep(200);
  keystroke('x');
  await sleep(500);
  const afterType = await stripRect();
  const queryText = afterType?.snap?.query ?? '';
  if (!queryText.includes('x'))
    problems.push(
      `typing while hovering did not reach the field: query=${JSON.stringify(queryText)}`
    );
  else notes.push('keyboard retained while hovering');
  cgMove(box.x + box.w - 30, box.y + 12);

  const getShellUrl = async () =>
    JSON.parse(await shell.evaluate(`window.desktop.getState().then((s) => JSON.stringify(s))`))
      ?.url ?? null;
  // --- press feedback + release outside cancels ---
  rect = await stripRect();
  const urlBefore = await getShellUrl();
  const pressRow = rect.rows >= 3 ? 2 : Math.max(0, rect.rows - 1);
  cgMove(rect.sampleX + 60, rect.rowY(pressRow));
  await sleep(200);
  cgLeft(rect.sampleX + 60, rect.rowY(pressRow), 'kCGLeftMousePressed');
  await sleep(250);
  shot = takeShot();
  const pressLum = sample(shot, rect.sampleX, rect.rowY(pressRow))?.lum ?? -1;
  notes.push(`press lum base=${baseLum} hover=${hoverLum} press=${pressLum}`);
  if (!(pressLum > hoverLum + 3))
    problems.push(`press feedback not stronger than hover (hover ${hoverLum}, press ${pressLum})`);
  if ((await getShellUrl()) !== urlBefore)
    problems.push('suggestion accepted on press, before release');
  cgMove(box.x + box.w - 30, box.y + 12);
  await sleep(150);
  cgLeft(box.x + box.w - 30, box.y + 12, 'kCGLeftMouseReleased');
  await sleep(500);
  const urlAfterCancel = await getShellUrl();
  const snapCancel = JSON.parse(
    await shell.evaluate(`window.desktop.omniboxSnapshot().then((s) => JSON.stringify(s))`)
  );
  if (urlAfterCancel !== urlBefore)
    problems.push(`release outside still navigated: ${urlAfterCancel}`);
  if ((snapCancel?.suggestions?.length ?? 0) === 0) problems.push('release outside hid the strip');
  else notes.push('release outside cancelled: strip still visible, no navigation');
  shot = takeShot();
  const releasedLum = sample(shot, rect.sampleX, rect.rowY(pressRow))?.lum ?? -1;
  if (releasedLum > hoverLum + 6)
    problems.push(`pressed highlight lingered after outside release (${releasedLum})`);

  // --- release inside activates ---
  rect = await stripRect();
  cgMove(rect.sampleX + 60, rect.rowY(0));
  await sleep(150);
  cgLeft(rect.sampleX + 60, rect.rowY(0), 'kCGLeftMousePressed');
  await sleep(120);
  cgLeft(rect.sampleX + 60, rect.rowY(0), 'kCGLeftMouseReleased');
  await sleep(1800);
  const urlAccepted =
    JSON.parse(await shell.evaluate(`window.desktop.getState().then((s) => JSON.stringify(s))`))
      ?.url ?? null;
  const snapAccepted = JSON.parse(
    await shell.evaluate(`window.desktop.omniboxSnapshot().then((s) => JSON.stringify(s))`)
  );
  if (urlAccepted === urlBefore) problems.push('release inside did not accept the suggestion');
  const acceptedRows = snapAccepted?.suggestions?.length ?? 0;
  if (acceptedRows > 0) problems.push('strip still open after accept');
  notes.push(`accept: url=${JSON.stringify(urlAccepted)} hidden=${acceptedRows === 0}`);

  // --- quick typing / rapid updates ---
  rect = await openStrip('tr');
  if (rect) {
    keyCodes([51]); // backspace
    await sleep(150);
    keystroke('rove');
    const flicker = [];
    for (let i = 0; i < 12; i += 1) {
      const s = JSON.parse(
        await shell.evaluate(`window.desktop.omniboxSnapshot().then((s) => JSON.stringify(s))`)
      );
      flicker.push(
        `${(s?.suggestions?.length ?? 0) > 0 ? 'r' : '-'}${s?.suggestions?.length ?? 0}`
      );
      await sleep(45);
    }
    const final = JSON.parse(
      await shell.evaluate(`window.desktop.omniboxSnapshot().then((s) => JSON.stringify(s))`)
    );
    notes.push(`rapid updates: ${flicker.join(' ')} finalRows=${final?.suggestions?.length}`);
    if (/r\d+\s-/.test(flicker.join(' ')))
      problems.push(`strip flickered (hid) during rapid typing: ${flicker.join(' ')}`);
    if (!((final?.suggestions?.length ?? 0) > 0))
      problems.push('strip hidden after rapid typing settled');
  }

  // --- Escape hides, then reopen while the fade-out runs ---
  keyCodes([53]); // Escape closes (also the Escape-hide assertion)
  const fadeTrace = [];
  let retriggered = false;
  for (let i = 0; i < 14; i += 1) {
    const s = JSON.parse(
      await shell.evaluate(`window.desktop.omniboxSnapshot().then((s) => JSON.stringify(s))`)
    );
    const open = (s?.suggestions?.length ?? 0) > 0;
    fadeTrace.push(open ? '1' : '0');
    if (!open && !retriggered) {
      // Retype immediately so the show request lands inside the 120ms fade-out.
      keystroke('e');
      retriggered = true;
    }
    await sleep(30);
  }
  const escapedHidden = fadeTrace.includes('0');
  if (!escapedHidden) problems.push(`Escape did not hide the strip: ${fadeTrace.join('')}`);
  else notes.push(`Escape hides the strip; reopen-during-fade trace: ${fadeTrace.join('')}`);
  await sleep(400);
  const reopened = JSON.parse(
    await shell.evaluate(`window.desktop.omniboxSnapshot().then((s) => JSON.stringify(s))`)
  );
  if (!((reopened?.suggestions?.length ?? 0) > 0))
    problems.push(`strip did not reopen while fading out: ${fadeTrace.join('')}`);
  else {
    shot = takeShot();
    const rr = await stripRect();
    const l = rr ? (sample(shot, rr.sampleX, rr.rowY(0))?.lum ?? -1) : -1;
    notes.push(`reopen-during-fade row0 lum=${l}`);
    if (l < 25) problems.push(`reopened strip not drawn during fade (lum ${l})`);
  }

  // --- follow window drag ---
  rect = await openStrip('example.com');
  if (rect) {
    const before = winBox();
    const dragX = before.x + before.w - 160;
    const dragY = before.y + 10;
    cgMove(dragX, dragY);
    await sleep(120);
    cgLeft(dragX, dragY, 'kCGLeftMousePressed');
    for (let dx = 0; dx <= 180; dx += 45) {
      cgMove(dragX + dx, dragY + 90);
      await sleep(60);
    }
    cgLeft(dragX + 180, dragY + 90, 'kCGLeftMouseReleased');
    await sleep(600);
    const after = winBox();
    const moved = Math.abs(after.x - before.x - 180) < 40 && Math.abs(after.y - before.y - 90) < 40;
    if (!moved)
      problems.push(
        `window drag did not move the window as expected: before=${JSON.stringify(before)} after=${JSON.stringify(after)}`
      );
    box = after;
    rect = await stripRect();
    if (!rect || rect.rows === 0) problems.push('strip vanished while dragging the window');
    else {
      shot = takeShot();
      const dragLum = sample(shot, rect.sampleX, rect.rowY(0))?.lum ?? -1;
      notes.push(`drag follow: rows=${rect.rows} row0lum=${dragLum}`);
      if (dragLum < 25)
        problems.push(`strip pixels missing at expected follow position (lum ${dragLum})`);
    }
  }

  // --- resize repositions ---
  rect = await stripRect();
  if (rect && rect.rows > 0) {
    winSetSize(box.w - 260, box.h);
    await sleep(700);
    box = winBox();
    const moved2 = await stripRect();
    const shiftX = moved2 && rect ? Math.round(moved2.left - rect.left) : 0;
    const shiftY = moved2 && rect ? Math.round(moved2.top - rect.top) : 0;
    notes.push(`resize: bounds shift x=${shiftX} y=${shiftY} rows=${moved2?.rows}`);
    if (!moved2 || moved2.rows === 0) problems.push('strip lost after resize');
    else if (shiftX === 0 && shiftY === 0) problems.push('strip bounds did not move after resize');
    shot = takeShot();
    const l = sample(shot, moved2.sampleX, moved2.rowY(0))?.lum ?? -1;
    if (l < 25) problems.push(`strip not drawn at repositioned bounds after resize (lum ${l})`);
    winSetSize(box.w + 260, box.h);
    await sleep(400);
    box = winBox();
  }

  // --- keyboard accept (Down + Return) ---
  rect = await openStrip('example.com');
  if (rect) {
    keyCodes([125, 36]); // Down, Return
    await sleep(1200);
    const snapKb = JSON.parse(
      await shell.evaluate(`window.desktop.omniboxSnapshot().then((s) => JSON.stringify(s))`)
    );
    if ((snapKb?.suggestions?.length ?? 0) > 0)
      problems.push('Return did not accept the highlighted suggestion');
    else notes.push('keyboard accept closed the strip');
  }
  shell.ws.close();
} catch (error) {
  problems.push(`harness error: ${String(error)}; stderr=${stderr.slice(-300)}`);
} finally {
  child.kill('SIGTERM');
  await sleep(1500);
  if (child.exitCode === null) child.kill('SIGKILL');
  if (!process.env.KEEP_SHOTS) fs.rmSync(tmp, { recursive: true, force: true });
  else notes.push(`shots kept in ${tmp}`);
}

console.log(JSON.stringify({ problems, notes }, null, 2));
process.exit(problems.length === 0 ? 0 : 1);
