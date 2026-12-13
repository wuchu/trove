// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionQueueSnapshot, PermissionRequestState } from '../src/bridge/types';

type Listener<T> = (value: T) => void;

const queueListeners = new Set<Listener<PermissionQueueSnapshot>>();
const confirmListeners = new Set<Listener<{ id: string; title?: string; message?: string }>>();

const permissionBubbleOpen = vi.fn(async () => ({ ok: true }));
const permissionRespond = vi.fn(async () => ({ ok: true }));
const confirmRespond = vi.fn(async () => ({ ok: true }));

function request(id: string, origin: string, tabId: string | null): PermissionRequestState {
  return {
    id,
    tabId,
    permission: 'media',
    origin,
    requestingUrl: `${origin}/page`,
  };
}

const api = {
  onPermissionQueue: (listener: Listener<PermissionQueueSnapshot>) => {
    queueListeners.add(listener);
    return () => queueListeners.delete(listener);
  },
  onConfirmRequest: (listener: Listener<{ id: string; title?: string; message?: string }>) => {
    confirmListeners.add(listener);
    return () => confirmListeners.delete(listener);
  },
  permissionBubbleOpen,
  permissionRespond,
  confirmRespond,
  backendGetInfo: vi.fn(async () => ({ profile: 'development' })),
  tabsGetState: vi.fn(async () => ({
    tabs: [
      {
        id: 'tab-a',
        title: 'A',
        url: 'https://a.example/',
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: null,
        active: true,
        closable: true,
        owner: 'user',
        capturing: false,
        faviconUrl: null,
        audible: false,
        muted: false,
        secure: true,
        pendingUrl: null,
      },
    ],
    activeTabId: 'tab-a',
  })),
  sectionGetState: vi.fn(async () => ({
    activeSection: 'home',
    navCollapsed: true,
    sections: [],
  })),
  getWindowChrome: vi.fn(async () => null),
  appGetPreferences: vi.fn(async () => null),
};

const passiveApi = new Proxy(api as Record<string, unknown>, {
  get(target, property: string) {
    if (property in target) return target[property];
    if (property.startsWith('on')) {
      return () => () => undefined;
    }
    return vi.fn(async () => ({ ok: true }));
  },
});

let Shell: typeof import('../src/shell/Shell').Shell;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function renderShell() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<Shell />);
  });
  await flush();
}

function text(): string {
  return host?.textContent ?? '';
}

function emitQueue(requests: PermissionRequestState[]) {
  act(() => {
    for (const listener of queueListeners) listener({ requests });
  });
}

beforeAll(async () => {
  (window as unknown as { desktop: unknown }).desktop = passiveApi;
  Shell = (await import('../src/shell/Shell')).Shell;
});

beforeEach(() => {
  permissionBubbleOpen.mockClear();
  permissionRespond.mockClear();
  confirmRespond.mockClear();
  queueListeners.clear();
  confirmListeners.clear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
});

describe('shell permission badge', () => {
  it('shows the active tab count in the address bar and opens the bubble on click', async () => {
    await renderShell();
    emitQueue([request('permission-1', 'https://a.example', 'tab-a')]);
    await flush();

    const badge = document.querySelector('#permission-badge');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('1');
    expect(badge?.getAttribute('aria-label')).toContain('1');

    act(() => {
      (badge as HTMLButtonElement).click();
    });
    await flush();
    expect(permissionBubbleOpen).toHaveBeenCalledTimes(1);
  });

  it('counts only requests that belong to the active tab', async () => {
    await renderShell();
    emitQueue([
      request('permission-1', 'https://a.example', 'tab-a'),
      request('permission-2', 'https://b.example', 'tab-a'),
      request('permission-3', 'https://c.example', 'tab-b'),
    ]);
    await flush();

    const badge = document.querySelector('#permission-badge');
    expect(badge?.textContent).toContain('2');
  });

  it('hides the badge for background-tab requests and when the queue drains', async () => {
    await renderShell();
    emitQueue([request('permission-4', 'https://b.example', 'tab-b')]);
    await flush();
    expect(document.querySelector('#permission-badge')).toBeNull();

    emitQueue([]);
    await flush();
    expect(document.querySelector('#permission-badge')).toBeNull();
  });

  it('no longer renders a permission modal and leaves Escape to the page', async () => {
    await renderShell();
    emitQueue([request('permission-5', 'https://c.example', 'tab-a')]);
    await flush();

    expect(document.querySelector('#modal-layer')).toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    await flush();
    expect(permissionRespond).not.toHaveBeenCalled();
    expect(text()).not.toContain('已超时');
  });
});

describe('shell confirm modal', () => {
  it('still answers confirmations through the modal', async () => {
    await renderShell();
    act(() => {
      for (const listener of confirmListeners) {
        listener({ id: 'confirm-1', title: '关闭用户标签', message: '需要确认' });
      }
    });
    await flush();
    expect(text()).toContain('关闭用户标签');

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    await flush();
    expect(confirmRespond).toHaveBeenCalledWith('confirm-1', false);
  });
});
