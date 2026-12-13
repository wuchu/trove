import type { IpcMainInvokeEvent } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { createTabIdentityIpcHandlers } from '../src/browser/tab-identity-ipc';

const event = {} as IpcMainInvokeEvent;

function setup(options: { trusted?: boolean; muted?: boolean } = {}) {
  const resolveFavicon = vi.fn(async () => 'data:image/png;base64,AAAA');
  const setMuted = vi.fn(() => options.muted ?? true);
  const showContextMenu = vi.fn();
  const handlers = createTabIdentityIpcHandlers({
    isTrusted: () => options.trusted ?? true,
    resolveFavicon,
    setMuted,
    showContextMenu,
  });
  return { handlers, resolveFavicon, setMuted, showContextMenu };
}

describe('tab identity IPC handlers', () => {
  it('rejects an untrusted sender before touching any dependency', async () => {
    const { handlers, resolveFavicon, setMuted, showContextMenu } = setup({ trusted: false });

    await expect(handlers.favicon(event, 'https://example.com/favicon.ico')).resolves.toEqual({
      ok: false,
      dataUrl: null,
      error: 'untrusted',
    });
    expect(handlers.setMuted(event, { tabId: 'tab-1', muted: true })).toEqual({
      ok: false,
      error: 'untrusted',
    });
    expect(handlers.contextMenu(event, { tabId: 'tab-1', x: 1, y: 2 })).toEqual({
      ok: false,
      error: 'untrusted',
    });
    expect(resolveFavicon).not.toHaveBeenCalled();
    expect(setMuted).not.toHaveBeenCalled();
    expect(showContextMenu).not.toHaveBeenCalled();
  });

  it('only resolves http(s) icon URLs', async () => {
    const { handlers, resolveFavicon } = setup();

    for (const raw of [null, '', 'data:image/png;base64,AA', 'file:///etc/passwd']) {
      await expect(handlers.favicon(event, raw)).resolves.toEqual({
        ok: false,
        dataUrl: null,
        error: 'invalid-url',
      });
    }
    expect(resolveFavicon).not.toHaveBeenCalled();

    await expect(handlers.favicon(event, 'https://example.com/favicon.ico')).resolves.toEqual({
      ok: true,
      dataUrl: 'data:image/png;base64,AAAA',
    });
    expect(resolveFavicon).toHaveBeenCalledWith('https://example.com/favicon.ico');
  });

  it('resolves a missing icon to a null data URL without failing', async () => {
    const { handlers, resolveFavicon } = setup();
    resolveFavicon.mockResolvedValue(null);

    await expect(handlers.favicon(event, 'https://example.com/favicon.ico')).resolves.toEqual({
      ok: true,
      dataUrl: null,
    });
  });

  it('validates mute input and reports a missing tab', async () => {
    const { handlers, setMuted } = setup();

    expect(handlers.setMuted(event, null)).toEqual({ ok: false, error: 'invalid-input' });
    expect(handlers.setMuted(event, { tabId: '  ', muted: true })).toEqual({
      ok: false,
      error: 'invalid-tab-id',
    });
    expect(handlers.setMuted(event, { tabId: 'tab-1', muted: 'yes' })).toEqual({
      ok: false,
      error: 'invalid-muted-flag',
    });
    expect(setMuted).not.toHaveBeenCalled();

    setMuted.mockReturnValueOnce(false);
    expect(handlers.setMuted(event, { tabId: 'tab-1', muted: true })).toEqual({
      ok: false,
      error: 'tab-not-found',
    });
  });

  it('forwards muted state for the addressed tab without activating anything', () => {
    const { handlers, setMuted } = setup();

    expect(handlers.setMuted(event, { tabId: ' tab-1 ', muted: true })).toEqual({ ok: true });
    expect(setMuted).toHaveBeenCalledWith('tab-1', true);
  });

  it('opens the context menu for the addressed tab and defaults coordinates', () => {
    const { handlers, showContextMenu } = setup();

    expect(handlers.contextMenu(event, { tabId: 'tab-2', x: 140, y: 22 })).toEqual({ ok: true });
    expect(showContextMenu).toHaveBeenLastCalledWith('tab-2', 140, 22);

    expect(handlers.contextMenu(event, { tabId: 'tab-2', x: 'nope', y: Number.NaN })).toEqual({
      ok: true,
    });
    expect(showContextMenu).toHaveBeenLastCalledWith('tab-2', 0, 0);

    expect(handlers.contextMenu(event, { x: 1, y: 2 })).toEqual({
      ok: false,
      error: 'invalid-tab-id',
    });
  });
});
