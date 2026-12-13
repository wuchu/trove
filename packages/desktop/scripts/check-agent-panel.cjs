const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PRELOAD = path.join(__dirname, 'agent-panel-mock-preload.cjs');
const RENDERER = path.join(__dirname, '..', 'renderer', 'ui', 'pages', 'index.html');
const SCREENSHOT = path.join(os.tmpdir(), 'trove-shell-check.png');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(win, script, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await win.webContents.executeJavaScript(`(() => { ${script} })()`);
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for: ${script.slice(0, 120)}`);
}

app.whenReady().then(async () => {
  const result = {};
  let win = null;

  try {
    win = new BrowserWindow({
      width: 1280,
      height: 900,
      title: 'Desktop shell check',
      show: true,
      webPreferences: {
        preload: PRELOAD,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });
    await win.loadFile(RENDERER);

    await waitFor(win, `return document.querySelectorAll('#tab-list .tab').length >= 1;`);
    result.shell = await win.webContents.executeJavaScript(`(() => ({
      hasRail: Boolean(document.getElementById('nav-rail')),
      hasAddress: Boolean(document.getElementById('address')),
      hasTabStrip: Boolean(document.getElementById('tab-list'))
    }))()`);

    result.panels = {};
    await waitFor(
      win,
      `return document.getElementById('toggle-chat').getAttribute('aria-pressed') === 'true';`
    );
    await win.webContents.executeJavaScript(`document.getElementById('toggle-chat').click(); true`);
    await waitFor(
      win,
      `return document.getElementById('toggle-chat').getAttribute('aria-pressed') === 'false';`
    );
    result.panels.chatClosed = true;
    await win.webContents.executeJavaScript(`document.getElementById('toggle-chat').click(); true`);
    await waitFor(
      win,
      `return document.getElementById('toggle-chat').getAttribute('aria-pressed') === 'true';`
    );
    result.panels.chatRestored = true;

    await waitFor(
      win,
      `return document.getElementById('toggle-capture').getAttribute('aria-pressed') === 'false';`
    );
    await win.webContents.executeJavaScript(
      `document.getElementById('toggle-capture').click(); true`
    );
    await waitFor(
      win,
      `return document.getElementById('toggle-capture').getAttribute('aria-pressed') === 'true';`
    );
    result.panels.captureOpened = true;
    await win.webContents.executeJavaScript(
      `document.getElementById('toggle-capture').click(); true`
    );
    await waitFor(
      win,
      `return document.getElementById('toggle-capture').getAttribute('aria-pressed') === 'false';`
    );
    result.panels.captureClosed = true;

    result.tabsInitial = await win.webContents.executeJavaScript(`(() => ({
      count: document.querySelectorAll('#tab-list .tab').length,
      titles: [...document.querySelectorAll('#tab-list .tab-title')].map((el) => el.textContent),
      active: document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''
    }))()`);

    await win.webContents.executeJavaScript(`document.getElementById('tab-new').click(); true`);
    await waitFor(win, `return document.querySelectorAll('#tab-list .tab').length === 2;`);
    result.tabCreated = await win.webContents.executeJavaScript(`(() => ({
      count: document.querySelectorAll('#tab-list .tab').length,
      active: document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''
    }))()`);

    await win.webContents.executeJavaScript(`(() => {
      const first = [...document.querySelectorAll('#tab-list .tab')]
        .find((tab) => tab.textContent.includes('Example'));
      first?.click();
      return true;
    })()`);
    await waitFor(
      win,
      `return document.querySelector('#tab-list .tab.active .tab-title')?.textContent.includes('Example');`
    );
    result.tabActivated = await win.webContents.executeJavaScript(
      `document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''`
    );

    await win.webContents.executeJavaScript(`(() => {
      const created = [...document.querySelectorAll('#tab-list .tab')]
        .find((tab) => tab.textContent.includes('新标签页'));
      created?.querySelector('.tab-close')?.click();
      return true;
    })()`);
    await waitFor(win, `return document.querySelectorAll('#tab-list .tab').length === 1;`);
    result.tabClosed = await win.webContents.executeJavaScript(`(() => ({
      count: document.querySelectorAll('#tab-list .tab').length,
      active: document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''
    }))()`);

    await win.webContents.executeJavaScript(
      `window.desktop.appOpenTab('library').then(() => true)`
    );
    await waitFor(
      win,
      `return document.querySelectorAll('#tab-list .tab').length === 2 &&
        document.querySelector('#tab-list .tab.active .tab-title')?.textContent.includes('媒体库');`
    );
    result.appTab = await win.webContents.executeJavaScript(`(() => ({
      count: document.querySelectorAll('#tab-list .tab').length,
      active: document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''
    }))()`);

    await win.webContents.executeJavaScript(`(() => {
      const page = [...document.querySelectorAll('#tab-list .tab')]
        .find((tab) => tab.textContent.includes('Example'));
      page?.click();
      return true;
    })()`);
    await waitFor(
      win,
      `return document.querySelector('#tab-list .tab.active .tab-title')?.textContent.includes('Example');`
    );
    result.pageAfterApp = await win.webContents.executeJavaScript(
      `document.querySelector('#tab-list .tab.active .tab-title')?.textContent ?? ''`
    );

    await sleep(150);
    const image = await win.webContents.capturePage();
    fs.writeFileSync(SCREENSHOT, image.toPNG());
    result.screenshot = { path: SCREENSHOT, size: image.getSize() };

    await win.webContents.executeJavaScript(
      `window.desktop.agentTestPermission().then(() => true)`
    );
    await waitFor(win, `return !!document.getElementById('permission-badge');`);
    result.permission = await win.webContents.executeJavaScript(`(() => {
      const badge = document.getElementById('permission-badge');
      return {
        visible: !!badge,
        text: badge ? badge.textContent : '',
        aria: badge ? badge.getAttribute('aria-label') : ''
      };
    })()`);
    await win.webContents.executeJavaScript(
      `document.getElementById('permission-badge').click(); true`
    );
    await win.webContents.executeJavaScript(
      `window.desktop.permissionRespond('perm-1', true).then(() => true)`
    );
    await waitFor(win, `return !document.getElementById('permission-badge');`);
    result.permissionResolved = await win.webContents.executeJavaScript(
      `!document.getElementById('permission-badge')`
    );

    await win.webContents.executeJavaScript(`window.desktop.agentTestConfirm().then(() => true)`);
    await waitFor(win, `return !document.getElementById('modal-layer').hidden;`);
    result.confirm = await win.webContents.executeJavaScript(`(() => ({
      title: document.getElementById('modal-title').textContent,
      body: document.getElementById('modal-body').textContent,
      allowLabel: document.getElementById('modal-allow').textContent,
      denyLabel: document.getElementById('modal-deny').textContent
    }))()`);
    await win.webContents.executeJavaScript(`document.getElementById('modal-deny').click(); true`);
    await waitFor(
      win,
      `const layer = document.getElementById('modal-layer');
        return !layer || layer.hidden;`
    );
    result.confirmResolved = await win.webContents.executeJavaScript(`(() => {
      const layer = document.getElementById('modal-layer');
      return !layer || layer.hidden;
    })()`);

    await win.webContents.executeJavaScript(`window.desktop.agentTestFind().then(() => true)`);
    await waitFor(
      win,
      `const bar = document.getElementById('find-bar');
        return Boolean(bar) && !bar.hidden &&
          document.getElementById('find-count').textContent === '1/2';`
    );
    result.find = await win.webContents.executeJavaScript(`(() => ({
      visible: !document.getElementById('find-bar').hidden,
      count: document.getElementById('find-count').textContent
    }))()`);
    await win.webContents.executeJavaScript(`document.getElementById('find-close').click(); true`);
    await waitFor(
      win,
      `return !document.getElementById('find-bar') || document.getElementById('find-bar').hidden;`
    );
    result.findClosed = await win.webContents.executeJavaScript(`(() => {
      const bar = document.getElementById('find-bar');
      return !bar || bar.hidden;
    })()`);

    result.ok =
      result.shell.hasRail === true &&
      result.shell.hasAddress === true &&
      result.shell.hasTabStrip === true &&
      result.panels.chatClosed === true &&
      result.panels.chatRestored === true &&
      result.panels.captureOpened === true &&
      result.panels.captureClosed === true &&
      result.tabsInitial.count === 1 &&
      result.tabsInitial.active.includes('Example') &&
      result.tabCreated.count === 2 &&
      result.tabCreated.active.includes('新标签页') &&
      result.tabActivated.includes('Example') &&
      result.tabClosed.count === 1 &&
      result.tabClosed.active.includes('Example') &&
      result.appTab.count === 2 &&
      result.appTab.active.includes('媒体库') &&
      result.pageAfterApp.includes('Example') &&
      result.permission.visible === true &&
      result.permission.text.includes('1') &&
      result.permission.aria.includes('权限请求') &&
      result.permissionResolved === true &&
      result.confirm.title.includes('关闭用户标签') &&
      result.confirm.allowLabel.includes('关闭标签') &&
      result.confirm.denyLabel.includes('保留标签') &&
      result.confirmResolved === true &&
      result.find.visible === true &&
      result.find.count === '1/2' &&
      result.findClosed === true;

    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    result.error = String(error);
    result.stack = error instanceof Error ? error.stack : undefined;
    if (win && !win.isDestroyed()) {
      try {
        const image = await win.webContents.capturePage();
        fs.writeFileSync(SCREENSHOT, image.toPNG());
        result.screenshot = { path: SCREENSHOT, size: image.getSize() };
      } catch {
        // Ignore screenshot failures.
      }
    }
    console.log(JSON.stringify(result, null, 2));
  } finally {
    try {
      win?.destroy();
    } catch {
      // Ignore cleanup failures.
    }
    app.quit();
  }
});
