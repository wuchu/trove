// Semi-manual verification demo for add-keychain-password-autofill 4.1/4.2 and
// polish-native-omnibox-strip 6.3. The human performs the real mouse/keyboard
// steps; the script prepares the isolated environment (dev profile, temp
// keychain, HTTPS login fixture) and asserts every outcome over CDP/AX, then
// prints a JSON result sheet to paste back. Run it from a terminal:
//   node packages/desktop/scripts/manual-verify-demo.mjs [--phase=keychain|omnibox|all]
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const SECURITY = '/usr/bin/security';
const phaseArg = (process.argv.find((a) => a.startsWith('--phase=')) ?? '--phase=all').slice(8);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-demo-'));
const debugPort = Number(process.env.DEMO_PORT ?? 9460);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
const notes = [];
const record = (id, desc, pass, note = '') => {
  checks.push({ id, desc, pass, note });
  console.log(`${pass === null ? '·' : pass ? '✔' : '✘'} ${id} ${desc}${note ? ` [${note}]` : ''}`);
};

const sh = (args) => execFileSync(SECURITY, args, { encoding: 'utf8' }).trim();
const jxa = (source) =>
  execFileSync('osascript', ['-l', 'JavaScript', '-e', source], { encoding: 'utf8' }).trim();
const pidScoped = (body) =>
  jxa(`
  var se = Application('System Events');
  var proc = null;
  var procs = se.processes();
  for (var q = 0; q < procs.length; q++) {
    try { if (Number(procs[q].unixId()) === ${child.pid}) { proc = procs[q]; break; } } catch (e) {}
  }
  if (!proc) 'NOPROC';
  else {
${body}
  }`);

const PAGE = `<!doctype html><meta charset="utf-8"><title>Login</title>
<form id="f" action="/submit" method="post">
<input id="u" type="text" autocomplete="username" style="width:220px;height:34px;margin:80px 0 0 320px">
<input id="p" type="password" autocomplete="current-password" style="width:220px;height:34px;margin:12px 0 0 320px">
<button type="submit">Sign in</button>
</form>
<script>window.__submits = 0;
document.getElementById('f').addEventListener('submit', (e) => { window.__submits += 1; e.preventDefault(); });</script>`;
const DEST = `<!doctype html><meta charset="utf-8"><title>Dest Page OK</title><h1>dest</h1>`;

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
  res.end(req.url.startsWith('/login') ? PAGE : DEST);
});
await new Promise((r) => tls.listen(0, '127.0.0.1', r));
const origin = `https://127.0.0.1:${tls.address().port}`;

const keychainPath = path.join(tmp, 'trove-demo.keychain-db');
const savedSearchList = sh(['list-keychains', '-d', 'user'])
  .split('\n')
  .map((l) => l.trim().replace(/^"|"$/g, ''))
  .filter(Boolean);
if (phaseArg !== 'omnibox') {
  sh(['create-keychain', '-p', 'demopw', keychainPath]);
  sh(['add-internet-password', '-a', 'tester', '-s', '127.0.0.1', '-w', 'menu-p4ss', keychainPath]);
}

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
    stdio: ['ignore', 'inherit', 'pipe'],
    env: {
      ...process.env,
      BMR_PROFILE: 'development',
      BMR_HOME: path.join(tmp, 'data'),
      TROVE_KEYCHAIN_PATH: keychainPath,
    },
  }
);
let stderr = '';
child.stderr?.on('data', (c) => {
  stderr += String(c);
});

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = async (q) => (await rl.question(`\n${q}\n> `)).trim();
const yes = async (q) => ['y', 'yes', '是'].includes((await ask(`${q} [y/n]`)).toLowerCase());

async function main() {
  const shell = await connect(
    (await waitFor((u) => u.endsWith('/pages/index.html'))).webSocketDebuggerUrl
  );
  await sleep(1500);
  await shell.send('Runtime.enable');
  pidScoped(
    'proc.frontmost = true; try { proc.windows[0].actions["AXRaise"].perform(); } catch (e) {} "ok";'
  );
  console.log('\n窗口已置前。请只看这个 Trove (Development) 窗口操作。');

  const rows = async () => {
    const s = JSON.parse(
      await shell.evaluate('window.desktop.omniboxSnapshot().then((s) => JSON.stringify(s))')
    );
    return s?.suggestions?.length ?? 0;
  };
  const shellUrl = async () =>
    JSON.parse(await shell.evaluate('window.desktop.getState().then((s) => JSON.stringify(s))'))
      ?.url ?? null;

  // ---------------- Phase A: keychain context menu (4.1 / 4.2) ----------------
  let page = null;
  if (phaseArg !== 'omnibox') {
    console.log('\n===== 阶段 A：钥匙串右键填充（任务 4.1 / 4.2） =====');
    const enable = await shell.evaluate(
      'window.desktop.appSetKeychainAutofill(true).then((r) => JSON.stringify(r))'
    );
    record('A0', '开启钥匙串自动填充开关', JSON.parse(enable).ok === true, enable);
    await shell.evaluate(`window.desktop.tabCreate(${JSON.stringify(`${origin}/login`)})`);
    const target = await waitFor((u) => u.includes('/login'));
    page = await connect(target.webSocketDebuggerUrl);
    await page.send('Runtime.enable');
    await sleep(800);
    await page.evaluate("(() => { document.getElementById('u').focus(); })()");
    await page.send('Input.insertText', { text: 'tester' });
    await sleep(400);

    const menuScan = () =>
      pidScoped(`
      var hit = null;
      var bars = proc.menuBars();
      for (var b = 0; b < bars.length && !hit; b++) {
        var items; try { items = bars[b].menuBarItems(); } catch (e) { continue; }
        for (var i = 0; i < items.length && !hit; i++) {
          try {
            var sub = items[i].menus[0].menuItems();
            for (var k = 0; k < sub.length; k++) {
              var nm = ''; try { nm = sub[k].name(); } catch (e) {}
              if (nm.indexOf('填充登录') >= 0 || nm.toLowerCase().indexOf('fill') >= 0) { hit = ['menubar', b, i, k]; break; }
            }
          } catch (e) {}
        }
      }
      if (!hit) {
        try {
          var menus = proc.menus();
          for (var m = 0; m < menus.length && !hit; m++) {
            var sub2; try { sub2 = menus[m].menuItems(); } catch (e) { continue; }
            for (var k2 = 0; k2 < sub2.length && !hit; k2++) {
              var nm2 = ''; try { nm2 = sub2[k2].name(); } catch (e) {}
              if (nm2.indexOf('填充登录') >= 0 || nm2.toLowerCase().indexOf('fill') >= 0) { hit = ['menu', m, k2]; break; }
            }
          }
        } catch (e) {}
      }
      JSON.stringify(hit);`);

    console.log('请【用真实鼠标右键点击密码输入框】，保持菜单打开，脚本正在检测…');
    console.log('若系统弹出钥匙串授权对话框,请点击「始终允许」。');
    let found = null;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline && !found) {
      const probe = menuScan();
      if (probe && probe !== 'null' && probe !== 'NOPROC') found = JSON.parse(probe);
      else await sleep(400);
    }
    record(
      'A1',
      '真实右键打开原生菜单且包含「填充登录」',
      Boolean(found),
      found ? JSON.stringify(found) : '未检测到菜单'
    );
    if (found) {
      const seen = await yes('菜单里是否列出了账号 tester(或没有账号时的禁用项)?');
      record('A2', '子菜单账号列表正确', seen);
      console.log('请点击 tester 菜单项完成填充。');
      await sleep(2500);
      const filled = JSON.parse(
        await page.evaluate(
          "JSON.stringify({u: document.getElementById('u').value, p: document.getElementById('p').value, s: window.__submits})"
        )
      );
      record(
        'A3',
        '填充后密码字段 = menu-p4ss 且未触发表单提交',
        filled.p === 'menu-p4ss' && filled.s === 0,
        JSON.stringify(filled)
      );
    }

    await page.evaluate(
      "(() => { document.getElementById('u').value=''; document.getElementById('p').value=''; })()"
    );
    console.log('\n【任务 4.2】请再次右键密码框打开菜单，然后按 Escape 取消（不要选任何项）。');
    let found2 = null;
    const d2 = Date.now() + 45000;
    while (Date.now() < d2 && !found2) {
      const probe = menuScan();
      if (probe && probe !== 'null' && probe !== 'NOPROC') found2 = JSON.parse(probe);
      else await sleep(400);
    }
    record('A4', '取消路径:菜单可再次打开', Boolean(found2));
    const escOk = await yes('你已按 Escape 关闭菜单,且字段保持为空?');
    const after = JSON.parse(
      await page.evaluate(
        "JSON.stringify({u: document.getElementById('u').value, p: document.getElementById('p').value})"
      )
    );
    record(
      'A5',
      'Escape 取消后字段无变化',
      escOk && after.u === '' && after.p === '',
      JSON.stringify(after)
    );
  }

  // ---------------- Phase B: native omnibox strip (6.3) ----------------
  if (phaseArg !== 'keychain') {
    console.log('\n===== 阶段 B：原生地址栏建议条（任务 6.3） =====');
    console.log('【B1 打开】请真实鼠标点击地址栏,输入 example.com,等建议条出现(≥2 行)。');
    let r = 0;
    const d1 = Date.now() + 40000;
    while (Date.now() < d1 && r < 2) {
      r = await rows();
      if (r < 2) await sleep(400);
    }
    record('B1', '真实点击+键入后建议条打开(≥2行)', r >= 2, `rows=${r}`);
    const posOk = await yes('建议条是否紧贴地址栏下方、宽度合适、没有遮挡错位?');
    record('B2', '建议条位置/尺寸目检', posOk);

    console.log('【B3 悬停】鼠标悬停第 2 行 → 应有高亮;移开后高亮消失。');
    record('B3', '悬停高亮/移出清除（目检）', await yes('悬停高亮与移出清除都正常?'));

    console.log('【B4 按压+移出取消】在第 1 行按住鼠标(应看到更深的按下态),拖出建议条外再松开。');
    const pressOk = await yes('按住时有明显按下反馈?');
    record('B4a', '按下反馈（目检）', pressOk);
    await sleep(800);
    const urlB4 = await shellUrl();
    const rowsB4 = await rows();
    record('B4b', '松手在条外:未导航且建议条仍在', rowsB4 >= 2, `url=${urlB4} rows=${rowsB4}`);

    console.log('【B5 条内点击接受】点击任意一行。');
    await sleep(3000);
    const urlB5 = await shellUrl();
    const rowsB5 = await rows();
    record(
      'B5',
      '条内点击:完成导航且建议条收起',
      urlB5 !== urlB4 && rowsB5 === 0,
      `url=${urlB5} rows=${rowsB5}`
    );

    console.log('【B6 快速输入】地址栏输入 tr,快速连按退格1次再输入 rove。');
    await sleep(1200);
    const samples = [];
    for (let i = 0; i < 14; i += 1) {
      samples.push(await rows());
      await sleep(45);
    }
    record(
      'B6a',
      '快速输入期间建议条未闪烁消失',
      !samples.some((v, i) => v === 0 && i > 0 && i < samples.length - 2),
      samples.join(',')
    );
    record('B6b', '快速输入目检无闪烁', await yes('肉眼没有看到整条消失/跳动?'));

    console.log('【B7 Escape+淡出中重开】输入文字让建议条打开,按 Escape,立刻再输入一个字符。');
    const d3 = Date.now() + 30000;
    let closed = false;
    while (Date.now() < d3 && !closed) {
      closed = (await rows()) === 0;
      await sleep(150);
    }
    record('B7a', 'Escape 收起建议条', closed);
    await sleep(400);
    const reopened = (await rows()) >= 1;
    record('B7b', '淡出期间重新键入可再次打开', reopened);

    console.log('【B8 跟随拖窗】让建议条保持打开,从标题栏拖动窗口一段距离。');
    record(
      'B8a',
      '拖动后建议条仍在(数据)',
      await (async () => {
        const x = await rows();
        return x >= 1;
      })()
    );
    record('B8b', '拖动窗口时建议条实时跟随(目检)', await yes('建议条全程跟窗移动、无脱离/残影?'));

    console.log('【B9 调整窗口大小】保持建议条打开,拖窗口边缘改变宽度。');
    record('B9', '调整后建议条位置正确且不丢失', await yes('建议条重定位正确、未消失?'));

    console.log('【B10 键盘接受】输入 example.com 后按 ↓ 再按回车。');
    const urlBefore = await shellUrl();
    const d4 = Date.now() + 30000;
    let kbOk = false;
    while (Date.now() < d4 && !kbOk) {
      await sleep(500);
      const u = await shellUrl();
      if (u !== urlBefore && (await rows()) === 0) kbOk = true;
    }
    record('B10', '↓+回车键盘接受建议并导航', kbOk, `url=${await shellUrl()}`);
  }

  console.log('\n全部步骤完成,即将关闭开发实例并清理临时钥匙串。');
  await ask('按回车结束…');
}

let mainErr = null;
try {
  await main();
} catch (e) {
  mainErr = String(e);
  problems(e);
}
function problems(e) {
  notes.push(`demo error: ${e}; stderr=${stderr.slice(-300)}`);
}
child.kill('SIGTERM');
await sleep(1500);
if (child.exitCode === null) child.kill('SIGKILL');
tls.close();
try {
  if (fs.existsSync(keychainPath)) sh(['delete-keychain', keychainPath]);
} catch {
  /* gone */
}
execFileSync(SECURITY, ['list-keychains', '-d', 'user', '-s', ...savedSearchList], {
  stdio: 'ignore',
});
fs.rmSync(tmp, { recursive: true, force: true });
rl.close();
console.log('\n==== 结果 JSON(请粘贴回对话) ====');
console.log(JSON.stringify({ phaseArg, checks, notes, aborted: mainErr }, null, 2));
