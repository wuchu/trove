import type { IpcMainInvokeEvent } from 'electron';
import { isFetchableIconUrl } from './favicon';

export interface TabIdentityIpcDeps {
  isTrusted: (event: IpcMainInvokeEvent) => boolean;
  resolveFavicon: (url: string) => Promise<string | null>;
  setMuted: (tabId: string, muted: boolean) => boolean;
  showContextMenu: (tabId: string, x: number, y: number) => void;
}

/**
 * Handlers for the identity/audio controls in the tab strip. Extracted so the
 * trust gate and argument validation are unit-testable without Electron.
 */
export function createTabIdentityIpcHandlers(deps: TabIdentityIpcDeps) {
  const favicon = async (event: IpcMainInvokeEvent, raw: unknown) => {
    if (!deps.isTrusted(event)) return { ok: false, dataUrl: null, error: 'untrusted' };
    if (typeof raw !== 'string' || !isFetchableIconUrl(raw)) {
      return { ok: false, dataUrl: null, error: 'invalid-url' };
    }
    return { ok: true, dataUrl: await deps.resolveFavicon(raw) };
  };

  const setMuted = (event: IpcMainInvokeEvent, raw: unknown) => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const tabId = record.tabId;
    if (typeof tabId !== 'string' || !tabId.trim()) {
      return { ok: false, error: 'invalid-tab-id' };
    }
    if (typeof record.muted !== 'boolean') return { ok: false, error: 'invalid-muted-flag' };
    if (!deps.setMuted(tabId.trim(), record.muted)) return { ok: false, error: 'tab-not-found' };
    return { ok: true };
  };

  const contextMenu = (event: IpcMainInvokeEvent, raw: unknown) => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const tabId = record.tabId;
    if (typeof tabId !== 'string' || !tabId.trim()) {
      return { ok: false, error: 'invalid-tab-id' };
    }
    const x = typeof record.x === 'number' && Number.isFinite(record.x) ? record.x : 0;
    const y = typeof record.y === 'number' && Number.isFinite(record.y) ? record.y : 0;
    deps.showContextMenu(tabId.trim(), x, y);
    return { ok: true };
  };

  return { favicon, setMuted, contextMenu };
}
