import type { WebContentsView, WebPreferences } from 'electron';
import { installSessionPermissionHandlers, type PermissionQueue } from './permissions';
import { normalizeNavigationUrl } from './ipc/contract';
import { isTroveUrl } from './browser/internal-routes';
import { session } from 'electron';

export function contentWebPreferences(partition = 'persist:web'): WebPreferences {
  return {
    partition,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    webviewTag: false,
    backgroundThrottling: false,
  };
}

export function hardenWebSession(partition: string, permissionQueue: PermissionQueue): void {
  installSessionPermissionHandlers(session.fromPartition(partition), permissionQueue);
}

export function hardenContentView(
  view: WebContentsView,
  onPopup: (url: string) => void,
  onInternalPopup?: (url: string) => void
): void {
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (isTroveUrl(url)) {
      onInternalPopup?.(url);
      return { action: 'deny' };
    }
    const normalized = normalizeNavigationUrl(url);
    if (normalized) onPopup(normalized);
    return { action: 'deny' };
  });

  view.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
}

export function hardenChromeView(view: WebContentsView): void {
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
}
