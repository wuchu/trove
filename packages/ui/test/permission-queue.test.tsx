// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionQueueSnapshot } from '../src/bridge/types';

type Listener<T> = (value: T) => void;

const queueListeners = new Set<Listener<PermissionQueueSnapshot>>();
const confirmListeners = new Set<Listener<{ id: string; title?: string; message?: string }>>();

const permissionRespond = vi.fn(async () => ({ ok: true }));

function request(id: string, origin: string): PermissionQueueSnapshot {
  return {
    current: {
      id,
      origin,
      permission: 'notifications',
      requestingUrl: `${origin}/page`,
    },
    pending: 0,
    notice: null,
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
  confirmRespond: vi.fn(async () => ({ ok: true })),
  permissionRespond,
  backendGetInfo: vi.fn(async () => ({ profile: 'development' })),
  tabsGetState: vi.fn(async () => ({ tabs: [], activeTabId: null })),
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

function emitQueue(snapshot: PermissionQueueSnapshot) {
  act(() => {
    for (const listener of queueListeners) listener(snapshot);
  });
}

function clickButton(label: string) {
  const button = [...document.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === label
  );
  expect(button).toBeTruthy();
  act(() => {
    button!.click();
  });
}

beforeAll(async () => {
  (window as unknown as { desktop: unknown }).desktop = passiveApi;
  Shell = (await import('../src/shell/Shell')).Shell;
});

beforeEach(() => {
  permissionRespond.mockClear();
  queueListeners.clear();
  confirmListeners.clear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
});

describe('shell permission queue', () => {
  it('shows the head request with a pending count and advances after answering', async () => {
    await renderShell();
    emitQueue({ ...request('permission-1', 'https://a.example'), pending: 1 });
    await flush();

    expect(text()).toContain('权限请求');
    expect(text()).toContain('https://a.example');
    expect(text()).toContain('还有 1 个待处理请求');

    clickButton('允许');
    await flush();
    expect(permissionRespond).toHaveBeenCalledWith('permission-1', true);

    emitQueue(request('permission-2', 'https://b.example'));
    await flush();
    expect(text()).toContain('https://b.example');
    expect(text()).not.toContain('https://a.example');
  });

  it('treats Escape as deny for the current request', async () => {
    await renderShell();
    emitQueue(request('permission-3', 'https://c.example'));
    await flush();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    await flush();
    expect(permissionRespond).toHaveBeenCalledWith('permission-3', false);
  });

  it('surfaces a timeout notice when the queue drains without a current request', async () => {
    await renderShell();
    emitQueue({
      current: null,
      pending: 0,
      notice: { origin: 'https://d.example', permission: 'notifications' },
    });
    await flush();

    expect(text()).toContain('已超时');
    expect(text()).toContain('https://d.example');
  });
});
