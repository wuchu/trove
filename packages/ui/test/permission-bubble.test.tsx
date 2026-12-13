// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionBubbleState } from '../src/bridge/types';

type Listener<T> = (value: T) => void;

const stateListeners = new Set<Listener<PermissionBubbleState | null>>();
const permissionRespond = vi.fn(async () => ({ ok: true }));
const permissionBubbleDismiss = vi.fn(async () => ({ ok: true }));
const permissionBubbleSetHeight = vi.fn(async () => ({ ok: true }));

const api = {
  onPermissionBubbleState: (listener: Listener<PermissionBubbleState | null>) => {
    stateListeners.add(listener);
    return () => stateListeners.delete(listener);
  },
  permissionRespond,
  permissionBubbleDismiss,
  permissionBubbleSetHeight,
};

let PermissionBubble: typeof import('../src/permission-bubble/PermissionBubble').PermissionBubble;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function renderBubble() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<PermissionBubble />);
  });
  await flush();
}

function emit(state: PermissionBubbleState) {
  act(() => {
    for (const listener of stateListeners) listener(state);
  });
}

beforeAll(async () => {
  (window as unknown as { desktop: unknown }).desktop = api;
  PermissionBubble = (await import('../src/permission-bubble/PermissionBubble')).PermissionBubble;
});

beforeEach(() => {
  permissionRespond.mockClear();
  permissionBubbleDismiss.mockClear();
  permissionBubbleSetHeight.mockClear();
  stateListeners.clear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
});

const state: PermissionBubbleState = {
  request: {
    id: 'permission-1',
    tabId: 'tab-a',
    permission: 'media',
    origin: 'https://example.com',
    requestingUrl: 'https://embed.example.net/frame',
  },
  pending: 1,
};

describe('PermissionBubble', () => {
  it('renders the request with origin, frame page, and pending count', async () => {
    await renderBubble();
    emit(state);
    await flush();

    const text = host?.textContent ?? '';
    expect(text).toContain('使用摄像头/麦克风');
    expect(text).toContain('https://example.com');
    expect(text).toContain('https://embed.example.net/frame');
    expect(text).toContain('还有 1 个待处理请求');
  });

  it('allows and denies through the queue', async () => {
    await renderBubble();
    emit(state);
    await flush();

    act(() => {
      document.querySelector<HTMLButtonElement>('#permission-allow')!.click();
    });
    expect(permissionRespond).toHaveBeenCalledWith('permission-1', true);

    act(() => {
      document.querySelector<HTMLButtonElement>('#permission-deny')!.click();
    });
    expect(permissionRespond).toHaveBeenCalledWith('permission-1', false);
  });

  it('dismisses without deciding through close and Escape', async () => {
    await renderBubble();
    emit(state);
    await flush();

    act(() => {
      document.querySelector<HTMLButtonElement>('.permission-bubble-close')!.click();
    });
    expect(permissionBubbleDismiss).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(permissionBubbleDismiss).toHaveBeenCalledTimes(2);
    expect(permissionRespond).not.toHaveBeenCalled();
  });

  it('renders nothing when the state is cleared', async () => {
    await renderBubble();
    emit(state);
    await flush();
    expect(document.querySelector('.permission-bubble')).toBeTruthy();

    act(() => {
      for (const listener of stateListeners) listener(null);
    });
    await flush();
    expect(document.querySelector('.permission-bubble')).toBeNull();
  });
});
