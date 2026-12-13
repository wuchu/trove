const http = require('node:http');
const path = require('node:path');
const { app, BaseWindow, Menu, WebContentsView } = require('electron');

const { BrowserTabModel } = require(path.join(__dirname, '..', 'dist', 'browser', 'tab-model.js'));
const { FaviconCache, pickFaviconCandidate } = require(
  path.join(__dirname, '..', 'dist', 'browser', 'favicon.js')
);
const { fetchFaviconDataUrl } = require(
  path.join(__dirname, '..', 'dist', 'browser', 'favicon-fetch.js')
);
const { installApplicationMenu } = require(path.join(__dirname, '..', 'dist', 'menu.js'));

// The audio identity probe needs a playing page without a user gesture.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const ICON_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const PAGES = {
  '/icon-page': `<!doctype html><title>Icon Page</title><link rel="icon" href="/icon.png"><body>icon</body>`,
  '/plain-page': `<!doctype html><title>Plain Page</title><body>plain</body>`,
  '/late-icon': `<!doctype html><title>Late Icon Page</title><link rel="icon" href="/icon.png"><body>
    <script>
      setTimeout(() => {
        document.querySelector('link[rel~="icon"]').href = '/icon-2.png';
      }, 400);
    </script>
  </body>`,
  '/audio-page': `<!doctype html><title>Audio Page</title><body>
    <script>
      const ctx = new AudioContext();
      ctx.resume().then(() => {
        const osc = ctx.createOscillator();
        osc.connect(ctx.destination);
        osc.start();
      });
    </script>
  </body>`,
};

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/icon.png' || url.pathname === '/icon-2.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(ICON_PNG);
      return;
    }
    const page = PAGES[url.pathname];
    if (page) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(page);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function waitFor(predicate, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return predicate();
}

app.whenReady().then(async () => {
  const result = { ok: false, steps: [] };
  let win;
  let server;
  try {
    server = await startServer();
    const origin = `http://127.0.0.1:${server.address().port}`;

    win = new BaseWindow({ width: 900, height: 700, title: 'Tab check' });
    const model = new BrowserTabModel();
    const tabs = new Map();

    function create(id, closable) {
      const view = new WebContentsView();
      view.setBounds({ x: 0, y: 0, width: 900, height: 700 });
      model.add({ id, closable });
      const tab = {
        id,
        closable,
        view,
        faviconUrl: null,
        audible: false,
        muted: false,
        publishes: 0,
      };
      // Mirrors wireContentEvents: identity listeners only mutate runtime fields.
      view.webContents.on('audio-state-changed', (event) => {
        tab.audible = event.audible;
      });
      view.webContents.on('page-favicon-updated', (_event, favicons) => {
        const candidate = pickFaviconCandidate(favicons);
        if (candidate === tab.faviconUrl) return;
        tab.faviconUrl = candidate;
        tab.publishes += 1;
      });
      tabs.set(id, tab);
      return view;
    }

    async function load(id, title) {
      await tabs
        .get(id)
        .view.webContents.loadURL(
          `data:text/html,<title>${title}</title><body style="background:%23111">${title}</body>`
        );
    }

    function attach(id) {
      for (const tab of tabs.values()) {
        try {
          win.contentView.removeChildView(tab.view);
        } catch {
          // Not attached.
        }
      }
      const tab = tabs.get(id);
      win.contentView.addChildView(tab.view);
      model.activate(id);
      return win.contentView.children.includes(tab.view);
    }

    async function close(id) {
      const tab = tabs.get(id);
      if (!model.canClose(id)) return { closed: false, reason: 'not-closable' };
      try {
        win.contentView.removeChildView(tab.view);
      } catch {
        // Not attached.
      }
      const destroyed = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(tab.view.webContents.isDestroyed()), 1000);
        tab.view.webContents.once('destroyed', () => {
          clearTimeout(timer);
          resolve(true);
        });
      });
      tab.view.webContents.close();
      tabs.delete(id);
      const removal = model.remove(id);
      return { closed: true, destroyed: await destroyed, removal };
    }

    create('page-1', true);
    create('agent', false);
    create('page-2', true);
    await Promise.all([load('page-1', 'Page 1'), load('agent', 'Agent'), load('page-2', 'Page 2')]);

    result.steps.push({ attachedPage1: attach('page-1'), active: model.activeId });
    result.steps.push({ attachedPage2: attach('page-2'), active: model.activeId });

    const closedPage2 = await close('page-2');
    result.steps.push({
      closedPage2: closedPage2.closed,
      destroyedPage2: closedPage2.destroyed,
      nextActive: closedPage2.removal?.activeId ?? null,
    });
    result.attachedAfterClose = attach(model.activeId);

    result.steps.push({
      agentCloseRejected: model.canClose('agent') === false,
      // The model protects the sole remaining record, not "sole user page": an
      // agent tab keeps the strip non-empty, so the last user page stays closable.
      userPageClosableBesideAgent: model.canClose('page-1') === true,
    });

    create('page-3', true);
    await load('page-3', 'Page 3');
    attach('page-1');
    const closedPage1 = await close('page-1');
    result.steps.push({
      closedPage1: closedPage1.closed,
      destroyedPage1: closedPage1.destroyed,
      nextActive: closedPage1.removal?.activeId ?? null,
      page3Remains: tabs.has('page-3'),
      soleRecordCloseRejected: model.canClose(model.activeId) === false,
      order: model.list().map((tab) => tab.id),
    });

    result.title = await tabs.get('page-3').view.webContents.getTitle();

    // --- Identity fields published by the tab strip -------------------------
    create('icon-page', true);
    create('plain-page', true);
    create('late-icon', true);
    create('audio-page', true);

    const iconTab = tabs.get('icon-page');
    const faviconCache = new FaviconCache(fetchFaviconDataUrl);
    const iconFavicons = [];
    iconTab.view.webContents.on('page-favicon-updated', (_event, favicons) => {
      iconFavicons.push(...favicons);
    });
    await iconTab.view.webContents.loadURL(`${origin}/icon-page`);
    const iconSeen = await waitFor(() => iconTab.faviconUrl !== null);
    const iconResolved = iconSeen ? await faviconCache.resolve(iconTab.faviconUrl) : null;
    result.identity = {
      iconFavicon: iconTab.faviconUrl,
      iconExpected: `${origin}/icon.png`,
      iconCandidatesFetchable:
        iconFavicons.length > 0 && pickFaviconCandidate(iconFavicons) === iconFavicons[0],
      iconResolvesToDataUrl: iconResolved?.startsWith('data:image/') === true,
      nonFetchableCandidatesDropped:
        pickFaviconCandidate(['data:image/png;base64,AA', 'file:///etc/passwd']) === null,
      iconSeen,
    };

    const plainTab = tabs.get('plain-page');
    await plainTab.view.webContents.loadURL(`${origin}/plain-page`);
    // Give the favicon machinery time to report anything at all.
    await new Promise((resolve) => setTimeout(resolve, 500));
    // Chromium still probes /favicon.ico for a page that declares nothing; the
    // probe 404s here, so the state carries a URL but no renderable data and the
    // strip falls back to the domain tile.
    result.identity.plainFavicon = plainTab.faviconUrl;
    result.identity.plainProbesDefaultIcon =
      typeof plainTab.faviconUrl === 'string' && plainTab.faviconUrl.endsWith('/favicon.ico');
    result.identity.plainResolved = plainTab.faviconUrl
      ? await faviconCache.resolve(plainTab.faviconUrl)
      : null;
    result.identity.plainPublishes = plainTab.publishes;
    result.identity.plainTitle = plainTab.view.webContents.getTitle();

    const lateTab = tabs.get('late-icon');
    await lateTab.view.webContents.loadURL(`${origin}/late-icon`);
    const firstIcon = await waitFor(() => lateTab.faviconUrl !== null);
    const titleAtFirstIcon = lateTab.view.webContents.getTitle();
    const secondIcon = await waitFor(() => lateTab.faviconUrl === `${origin}/icon-2.png`, 4000);
    result.identity.lateIcon = {
      firstIcon,
      titleAtFirstIcon,
      titleAfterRepublish: lateTab.view.webContents.getTitle(),
      secondIcon,
      finalFavicon: lateTab.faviconUrl,
      publishes: lateTab.publishes,
    };

    const audioTab = tabs.get('audio-page');
    await audioTab.view.webContents.loadURL(`${origin}/audio-page`);
    const audibleSeen = await waitFor(() => audioTab.audible === true, 8000);
    result.identity.audible = audibleSeen;
    result.identity.audibleReported = audioTab.view.webContents.isCurrentlyAudible();

    // Mute a background tab: activation must not change, and the intent must be
    // replayable because a replacement WebContents starts unmuted.
    attach('page-3');
    const activeBeforeMute = model.activeId;
    audioTab.muted = true;
    audioTab.view.webContents.setAudioMuted(true);
    const replacement = new WebContentsView();
    const replacementStartsUnmuted = replacement.webContents.isAudioMuted();
    replacement.webContents.setAudioMuted(audioTab.muted);
    const replacementReMuted = replacement.webContents.isAudioMuted();
    replacement.webContents.close();
    result.identity.mute = {
      activeBeforeMute,
      activeAfterMute: model.activeId,
      mutedReadBack: audioTab.view.webContents.isAudioMuted(),
      replacementStartsUnmuted,
      replacementReMuted,
    };

    result.identity.published = model.list().map((record) => {
      const tab = tabs.get(record.id);
      return {
        id: record.id,
        closable: record.closable,
        faviconUrl: tab.faviconUrl,
        audible: tab.audible,
        muted: tab.muted,
      };
    });

    // --- Application menu wiring --------------------------------------------
    const calls = [];
    const record =
      (name) =>
      (...args) =>
        calls.push({ name, args });
    installApplicationMenu(
      {
        focusAddressBar: record('focusAddressBar'),
        back: record('back'),
        forward: record('forward'),
        reload: record('reload'),
        stop: record('stop'),
        toggleDevTools: record('toggleDevTools'),
        zoomIn: record('zoomIn'),
        zoomOut: record('zoomOut'),
        zoomReset: record('zoomReset'),
        newTab: record('newTab'),
        newTabToRight: record('newTabToRight'),
        duplicateTab: record('duplicateTab'),
        closeTab: record('closeTab'),
        closeOtherTabs: record('closeOtherTabs'),
        closeTabsToLeft: record('closeTabsToLeft'),
        closeTabsToRight: record('closeTabsToRight'),
        reopenClosedTab: record('reopenClosedTab'),
        closeWindow: record('closeWindow'),
        jumpToTab: (position) => calls.push({ name: 'jumpToTab', args: [position] }),
        jumpToLastTab: record('jumpToLastTab'),
        nextTab: record('nextTab'),
        previousTab: record('previousTab'),
        openInternalRoute: (route) => calls.push({ name: 'openInternalRoute', args: [route] }),
      },
      (key) => key
    );

    const flatMenu = [];
    const walkMenu = (items) => {
      for (const item of items) {
        flatMenu.push(item);
        if (item.submenu) walkMenu(item.submenu.items);
      }
    };
    walkMenu(Menu.getApplicationMenu().items);

    const byAccelerator = (accelerator) =>
      flatMenu.filter((item) => item.accelerator === accelerator);
    const describeItem = (item) => ({
      label: item.label,
      role: item.role ?? null,
      clickable: typeof item.click === 'function',
    });
    // Role items resolve natively and cannot be introspected, so only a
    // template-defined item (no role) is fired through its recorder.
    const fire = (accelerator) => {
      const matches = byAccelerator(accelerator);
      const probe = { matches: matches.map(describeItem), fired: null };
      const item = matches.find((candidate) => !candidate.role);
      if (!item) return probe;
      calls.length = 0;
      item.click();
      if (calls[0]) probe.fired = { name: calls[0].name, args: calls[0].args.map(String) };
      return probe;
    };

    result.menu = {
      cmdT: fire('CmdOrCtrl+T'),
      cmdW: fire('CmdOrCtrl+W'),
      cmdShiftW: fire('CmdOrCtrl+Shift+W'),
      cmdShiftT: fire('CmdOrCtrl+Shift+T'),
      cmdShiftD: fire('CmdOrCtrl+Shift+D'),
      cmd1: fire('CmdOrCtrl+1'),
      cmd3: fire('CmdOrCtrl+3'),
      cmd9: fire('CmdOrCtrl+9'),
      nextTab: fire('Control+Tab'),
      previousTab: fire('Control+Shift+Tab'),
      section4: fire('CmdOrCtrl+Shift+4'),
      // Cmd+W must have exactly one owner, and no built-in close role may
      // re-register it (the regression this change removes).
      cmdWOwners: byAccelerator('CmdOrCtrl+W').length,
      closeRoles: flatMenu.filter((item) => item.role === 'close').length,
      closeTabLabel: byAccelerator('CmdOrCtrl+W')[0]?.label ?? null,
    };

    const chromeProbe = new WebContentsView();
    const contentProbe = new WebContentsView();
    const overlayProbe = new WebContentsView();
    win.contentView.addChildView(chromeProbe);
    win.contentView.addChildView(contentProbe);
    win.contentView.addChildView(overlayProbe);

    win.contentView.removeChildView(contentProbe);
    win.contentView.addChildView(contentProbe);
    win.contentView.removeChildView(overlayProbe);
    win.contentView.addChildView(overlayProbe);
    const normalOrder = win.contentView.children;
    result.overlayAboveContentAfterTabSwitch =
      normalOrder.indexOf(overlayProbe) > normalOrder.indexOf(contentProbe);

    win.contentView.removeChildView(chromeProbe);
    win.contentView.addChildView(chromeProbe);
    const modalOrder = win.contentView.children;
    result.chromeAboveOverlayDuringModal =
      modalOrder.indexOf(chromeProbe) > modalOrder.indexOf(overlayProbe);

    win.contentView.removeChildView(contentProbe);
    win.contentView.addChildView(contentProbe);
    win.contentView.removeChildView(overlayProbe);
    win.contentView.addChildView(overlayProbe);
    const restoredOrder = win.contentView.children;
    result.overlayAboveContentAfterModal =
      restoredOrder.indexOf(overlayProbe) > restoredOrder.indexOf(contentProbe);

    result.ok =
      result.steps[0].attachedPage1 === true &&
      result.steps[0].active === 'page-1' &&
      result.steps[1].attachedPage2 === true &&
      result.steps[1].active === 'page-2' &&
      result.steps[2].closedPage2 === true &&
      result.steps[2].destroyedPage2 === true &&
      result.steps[2].nextActive === 'agent' &&
      result.attachedAfterClose === true &&
      result.steps[3].agentCloseRejected === true &&
      result.steps[3].userPageClosableBesideAgent === true &&
      result.steps[4].closedPage1 === true &&
      result.steps[4].destroyedPage1 === true &&
      result.steps[4].soleRecordCloseRejected === true &&
      result.steps[4].page3Remains === true &&
      result.title === 'Page 3' &&
      result.identity.iconSeen === true &&
      result.identity.iconFavicon === result.identity.iconExpected &&
      result.identity.iconCandidatesFetchable === true &&
      result.identity.iconResolvesToDataUrl === true &&
      result.identity.nonFetchableCandidatesDropped === true &&
      result.identity.plainProbesDefaultIcon === true &&
      result.identity.plainResolved === null &&
      result.identity.plainPublishes === 1 &&
      result.identity.plainTitle === 'Plain Page' &&
      result.identity.lateIcon.firstIcon === true &&
      result.identity.lateIcon.secondIcon === true &&
      result.identity.lateIcon.titleAtFirstIcon === 'Late Icon Page' &&
      result.identity.lateIcon.titleAfterRepublish === 'Late Icon Page' &&
      result.identity.lateIcon.finalFavicon === `${origin}/icon-2.png` &&
      result.identity.lateIcon.publishes === 2 &&
      result.identity.audible === true &&
      result.identity.audibleReported === true &&
      result.identity.mute.activeBeforeMute === 'page-3' &&
      result.identity.mute.activeAfterMute === 'page-3' &&
      result.identity.mute.mutedReadBack === true &&
      result.identity.mute.replacementStartsUnmuted === false &&
      result.identity.mute.replacementReMuted === true &&
      result.menu.cmdT.fired?.name === 'newTab' &&
      result.menu.cmdW.fired?.name === 'closeTab' &&
      result.menu.cmdShiftW.fired?.name === 'closeWindow' &&
      result.menu.cmdShiftT.fired?.name === 'reopenClosedTab' &&
      result.menu.cmdShiftD.fired?.name === 'duplicateTab' &&
      result.menu.cmd1.fired?.name === 'jumpToTab' &&
      result.menu.cmd1.fired?.args[0] === '1' &&
      result.menu.cmd3.fired?.args[0] === '3' &&
      result.menu.cmd9.fired?.name === 'jumpToLastTab' &&
      result.menu.nextTab.fired?.name === 'nextTab' &&
      result.menu.previousTab.fired?.name === 'previousTab' &&
      result.menu.section4.fired?.args[0] === 'automations' &&
      result.menu.cmdWOwners === 1 &&
      result.menu.closeRoles === 0 &&
      result.menu.closeTabLabel === 'native.menu.closeTab' &&
      result.overlayAboveContentAfterTabSwitch === true &&
      result.chromeAboveOverlayDuringModal === true &&
      result.overlayAboveContentAfterModal === true;
  } catch (error) {
    result.error = String(error);
    result.stack = error instanceof Error ? error.stack : undefined;
  }

  console.log(JSON.stringify(result, null, 2));
  win?.destroy();
  server?.close();
  app.exit(result.ok ? 0 : 1);
});
