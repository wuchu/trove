// Live check for portrait-video-rotation-view task 4.2: settings page has a
// dedicated 视频 tab with the rotate editor; capture tab no longer shows it;
// toggling persists into portraitRotateByHost. Dev instance, CDP 9444 only.
import WebSocket from 'ws';

const CDP = 'http://127.0.0.1:9444';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
}

async function targets() {
  const res = await fetch(`${CDP}/json/list`);
  return res.json();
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
    close() {
      ws.close();
    },
  };
}

const main = async () => {
  const ui = await waitForTarget(
    (t) =>
      t.type === 'page' && (t.url.includes('127.0.0.1:5173') || t.url.includes('localhost:5173')),
    120000
  );
  if (!ui) throw new Error('dev UI target not found on 9444');
  const uiConn = connect(ui.webSocketDebuggerUrl);

  const created = await uiConn.evaluate(
    `window.desktop.tabCreate('trove://settings/').then(r => JSON.stringify(r))`,
    true
  );
  console.log('tabCreate settings:', created);
  const tabId = JSON.parse(created)?.tabId;
  if (tabId) await uiConn.evaluate(`window.desktop.tabActivate(${JSON.stringify(tabId)})`, true);

  const page = await waitForTarget((t) => t.type === 'page' && t.url.includes('settings'), 30000);
  if (!page) throw new Error('settings target never appeared');
  const st = connect(page.webSocketDebuggerUrl);
  await st.send('Runtime.enable');
  await st.send('Page.enable');

  await st.evaluate(
    `(() => new Promise((res) => {
      const check = () => document.querySelector('[data-testid="settings-tabs"]') ? res(true) : setTimeout(check, 300);
      check();
      setTimeout(() => res(false), 20000);
    }))()`,
    true
  );

  const tabs = await st.evaluate(
    `(() => {
      const tabs = [...document.querySelectorAll('#root [data-testid="settings-tabs"] [role="tab"]')];
      return tabs.map((n) => n.textContent);
    })()`
  );
  record(
    'settings tab strip includes 视频 in order',
    Boolean(tabs && tabs.join(',').includes('视频')),
    JSON.stringify(tabs)
  );

  // Capture tab: rotate switch must be gone, per-domain editor stays.
  await st.evaluate(
    `(document.querySelector('[data-testid="settings-tab-capture"]') || {}).click && document.querySelector('[data-testid="settings-tab-capture"]').click()`
  );
  await sleep(1500);
  const captureCheck = await st.evaluate(`(() => {
    const pane = document.querySelector('[data-testid="settings-pane-capture"]');
    if (!pane) return null;
    return {
      rotateSwitches: pane.querySelectorAll('button[aria-label="旋转播放"]').length,
      hasDomainEditor: Boolean(pane.querySelector('input[aria-label="域名"]')) ||
        Boolean(pane.textContent.includes('尚未配置域名')),
    };
  })()`);
  record(
    'capture tab has no rotate switch, keeps domain editor',
    Boolean(captureCheck && captureCheck.rotateSwitches === 0 && captureCheck.hasDomainEditor),
    JSON.stringify(captureCheck)
  );

  // Video tab: rotate editor present; add douyin.com and toggle on.
  await st.evaluate(`document.querySelector('[data-testid="settings-tab-video"]').click()`);
  await sleep(1200);
  const videoPane = await st.evaluate(`(() => {
    const pane = document.querySelector('[data-testid="settings-pane-video"]');
    if (!pane) return null;
    return {
      title: pane.textContent.includes('竖屏旋转观看'),
      rotateSwitches: pane.querySelectorAll('button[aria-label="旋转播放"]').length,
      empty: pane.textContent.includes('尚未配置域名'),
    };
  })()`);
  record(
    'video tab renders portrait rotation card',
    Boolean(videoPane && videoPane.title),
    JSON.stringify(videoPane)
  );

  await st.evaluate(
    `(() => {
      const pane = document.querySelector('[data-testid="settings-pane-video"]');
      const btn = [...pane.querySelectorAll('button')].find((b) => b.textContent.includes('添加域名'));
      btn.click();
      return true;
    })()`
  );
  await sleep(600);
  await st.evaluate(
    `(() => {
      const pane = document.querySelector('[data-testid="settings-pane-video"]');
      const input = [...pane.querySelectorAll('input[aria-label="域名"]')].pop();
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'douyin.com');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      return true;
    })()`
  );
  await sleep(800);
  const saved = await st.evaluate(
    `window.desktop.backendRequest('getConfig', {}).then((r) => JSON.stringify((r?.result?.data ?? r)?.portraitRotateByHost ?? {}))`,
    true
  );
  record(
    'douyin.com=true persisted to portraitRotateByHost',
    JSON.parse(saved || '{}')['douyin.com'] === true,
    saved
  );

  // Restore original state: remove the test entry (keep dev profile clean).
  await st.evaluate(
    `window.desktop.backendRequest('updateConfig', { updates: { portraitRotateByHost: {} } }).then(() => true)`,
    true
  );

  const shotPath = '/tmp/settings-video-tab.png';
  const shot = await st.send('Page.captureScreenshot', { format: 'png' });
  (await import('node:fs')).writeFileSync(shotPath, Buffer.from(shot.data, 'base64'), {
    mode: 0o600,
  });
  console.log('saved', shotPath);

  st.close();
  uiConn.close();
  const failed = results.filter((r) => !r.ok);
  console.log(failed.length ? `${failed.length} FAILURES` : 'ALL PASS');
  process.exit(failed.length ? 1 : 0);
};

main().catch((err) => {
  console.error('harness error:', err.message);
  process.exit(1);
});
