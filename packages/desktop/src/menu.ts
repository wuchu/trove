import { Menu } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import type { MessageKey, MessageParams } from 'i18n';
import { SECTION_DEFINITIONS, SECTION_IDS } from './browser/app-routes';
import type { SectionId } from './window/layout';

interface MenuActions {
  focusAddressBar: () => void;
  back: () => void;
  forward: () => void;
  reload: () => void;
  stop: () => void;
  toggleDevTools: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomReset: () => void;
  newTab: () => void;
  newTabToRight: () => void;
  duplicateTab: () => void;
  closeTab: () => void;
  closeOtherTabs: () => void;
  closeTabsToLeft: () => void;
  closeTabsToRight: () => void;
  reopenClosedTab: () => void;
  closeWindow: () => void;
  jumpToTab: (position: number) => void;
  jumpToLastTab: () => void;
  nextTab: () => void;
  previousTab: () => void;
  selectSection: (section: SectionId) => void;
}

export function installApplicationMenu(
  actions: MenuActions,
  t: (key: MessageKey, params?: MessageParams) => string
): void {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [];

  if (isMac) {
    template.push({ role: 'appMenu' });
  }

  const tabItems: MenuItemConstructorOptions[] = [
    { label: t('native.menu.newTab'), accelerator: 'CmdOrCtrl+T', click: actions.newTab },
    { label: t('native.menu.newTabToRight'), click: actions.newTabToRight },
    {
      label: t('native.menu.duplicateTab'),
      accelerator: 'CmdOrCtrl+Shift+D',
      click: actions.duplicateTab,
    },
    {
      label: t('native.menu.reopenClosedTab'),
      accelerator: 'CmdOrCtrl+Shift+T',
      click: actions.reopenClosedTab,
    },
    { type: 'separator' },
    ...Array.from(
      { length: 8 },
      (_unused, index): MenuItemConstructorOptions => ({
        label: t('native.menu.jumpToTab', { number: index + 1 }),
        accelerator: `CmdOrCtrl+${index + 1}`,
        click: () => actions.jumpToTab(index + 1),
      })
    ),
    { label: t('native.menu.lastTab'), accelerator: 'CmdOrCtrl+9', click: actions.jumpToLastTab },
    { type: 'separator' },
    { label: t('native.menu.nextTab'), accelerator: 'Control+Tab', click: actions.nextTab },
    {
      label: t('native.menu.previousTab'),
      accelerator: 'Control+Shift+Tab',
      click: actions.previousTab,
    },
    { type: 'separator' },
    { label: t('native.menu.closeOtherTabs'), click: actions.closeOtherTabs },
    { label: t('native.menu.closeTabsToLeft'), click: actions.closeTabsToLeft },
    { label: t('native.menu.closeTabsToRight'), click: actions.closeTabsToRight },
    { label: t('native.menu.closeTab'), accelerator: 'CmdOrCtrl+W', click: actions.closeTab },
  ];

  const sectionItems: MenuItemConstructorOptions[] = SECTION_IDS.map(
    (section, index): MenuItemConstructorOptions => ({
      label: t(SECTION_DEFINITIONS[section].titleKey),
      accelerator: `CmdOrCtrl+Shift+${index + 1}`,
      click: () => actions.selectSection(section),
    })
  );

  template.push(
    {
      label: t('native.menu.file'),
      submenu: [
        {
          label: t('native.menu.focusAddressBar'),
          accelerator: 'CmdOrCtrl+L',
          click: actions.focusAddressBar,
        },
        { type: 'separator' },
        ...sectionItems,
        { type: 'separator' },
        {
          label: t('native.menu.closeWindow'),
          accelerator: 'CmdOrCtrl+Shift+W',
          click: actions.closeWindow,
        },
        ...(isMac ? [] : [{ role: 'quit' as const }]),
      ],
    },
    {
      label: t('native.menu.edit'),
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: t('native.menu.view'),
      submenu: [
        { label: t('native.menu.back'), accelerator: 'CmdOrCtrl+[', click: actions.back },
        {
          label: t('native.menu.forward'),
          accelerator: 'CmdOrCtrl+]',
          click: actions.forward,
        },
        { label: t('native.menu.reload'), accelerator: 'CmdOrCtrl+R', click: actions.reload },
        { label: t('native.menu.stop'), accelerator: 'CmdOrCtrl+.', click: actions.stop },
        { type: 'separator' },
        {
          label: t('native.menu.toggleDevTools'),
          accelerator: 'CmdOrCtrl+Shift+I',
          click: actions.toggleDevTools,
        },
        { type: 'separator' },
        { label: t('native.menu.zoomIn'), accelerator: 'CmdOrCtrl+Plus', click: actions.zoomIn },
        { label: t('native.menu.zoomOut'), accelerator: 'CmdOrCtrl+-', click: actions.zoomOut },
        {
          label: t('native.menu.actualSize'),
          accelerator: 'CmdOrCtrl+0',
          click: actions.zoomReset,
        },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { label: t('native.menu.tabs'), submenu: tabItems },
    {
      role: 'windowMenu',
      label: t('native.menu.window'),
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [{ role: 'front' as const }] : []),
      ],
    }
  );

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
