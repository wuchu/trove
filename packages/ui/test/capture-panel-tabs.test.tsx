// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSessionSnapshot, TabsState } from '../src/bridge/types';
import { makeTab } from './tab-state-fixture';

type Listener<T> = (value: T) => void;
type ActivityEntry = CaptureSessionSnapshot['activity'][number];

const tabsListeners = new Set<Listener<TabsState>>();
const captureListeners = new Set<Listener<CaptureSessionSnapshot>>();
const snapshots = new Map<string, CaptureSessionSnapshot>();

function counters(saved: number) {
  return {
    saved,
    duplicate: 0,
    skipped: 0,
    failed: 0,
    bytesSaved: 0,
    imagesSaved: 0,
    videosSaved: 0,
    videosQueued: 0,
    videosDownloading: 0,
    videosComplete: 0,
    videosIncomplete: 0,
    videosMuxed: 0,
  };
}

function entry(overrides: Partial<ActivityEntry>): ActivityEntry {
  return {
    id: overrides.sourceUrl ?? 'entry',
    status: 'saved',
    kind: 'image',
    at: '2026-12-14T10:00:00.000Z',
    sourceUrl: 'https://example.com/media.png',
    ...overrides,
  };
}

function snapshot(
  tabId: string,
  activity: ActivityEntry[] = [],
  status: 'idle' | 'active' = 'idle'
): CaptureSessionSnapshot {
  return {
    tabId,
    status,
    startedAt: status === 'active' ? '2026-12-14T00:00:00.000Z' : null,
    stoppedAt: null,
    errorReason: null,
    pageUrl: `https://example.com/${tabId}`,
    view: 'page',
    target: 'local',
    targetId: `view-${tabId}`,
    targetLabel: tabId,
    videoMode: 'off',
    gapFill: false,
    counters: counters(activity.filter((item) => item.status === 'saved').length),
    events: [],
    recentItems: [],
    activity,
  };
}

function tabs(activeTabId: string): TabsState {
  return {
    activeTabId,
    tabs: ['tab-a', 'tab-b'].map((id) =>
      makeTab({
        id,
        title: id,
        url: `https://example.com/${id}`,
        active: id === activeTabId,
        capturing: true,
      })
    ),
  };
}

const api = {
  onTabs: (listener: Listener<TabsState>) => {
    tabsListeners.add(listener);
    return () => tabsListeners.delete(listener);
  },
  onCaptureState: (listener: Listener<CaptureSessionSnapshot>) => {
    captureListeners.add(listener);
    return () => captureListeners.delete(listener);
  },
  tabsGetState: vi.fn(async () => tabs('tab-a')),
  captureGetState: vi.fn(async (tabId?: string) => (tabId ? (snapshots.get(tabId) ?? null) : null)),
  captureStart: vi.fn(async () => ({ ok: true })),
  captureStop: vi.fn(async () => ({ ok: true })),
  captureHoverPreview: vi.fn(
    async (_input: {
      url?: string;
      error?: boolean;
      width: number;
      height: number;
      anchorTop: number;
    }) => ({ ok: true })
  ),
  captureHoverPreviewHide: vi.fn(async () => ({ ok: true })),
  backendGetInfo: vi.fn(async () => ({ httpBaseUrl: 'http://localhost:18766' })),
  onGlass: () => () => undefined,
  getGlass: vi.fn(async () => ({
    active: false,
    backend: 'opaque',
    materialStyle: 'none',
    reason: 'test',
    fullscreen: false,
  })),
  capturePanelSetWidth: vi.fn(async () => ({ ok: true })),
};

let CapturePanel: typeof import('../src/capture/CapturePanel').CapturePanel;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function renderPanel() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<CapturePanel />);
  });
  await flush();
  await flush();
}

function text(): string {
  return host?.textContent ?? '';
}

function emitTabs(activeTabId: string) {
  act(() => {
    for (const listener of tabsListeners) listener(tabs(activeTabId));
  });
}

function emitCapture(value: CaptureSessionSnapshot) {
  act(() => {
    for (const listener of captureListeners) listener(value);
  });
}

function rowAt(index = 0): HTMLElement {
  const row = host!.querySelectorAll<HTMLElement>('.capture-feed-row')[index];
  if (!row) throw new Error(`missing row ${index}`);
  return row;
}

function hover(row: HTMLElement) {
  act(() => {
    row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }));
  });
}

function leave(row: HTMLElement) {
  act(() => {
    row.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
  });
}

beforeAll(async () => {
  (window as unknown as { desktop: unknown }).desktop = api;
  ({ CapturePanel } = await import('../src/capture/CapturePanel'));
});

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia =
    window.matchMedia ||
    ((query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList);
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
  snapshots.clear();
  snapshots.set(
    'tab-a',
    snapshot('tab-a', [
      entry({
        sourceUrl: 'https://example.com/tab-a/photo.png',
        hash: 'hash-a',
        size: 1024,
        mimeType: 'image/png',
        width: 800,
        height: 600,
      }),
    ])
  );
  snapshots.set(
    'tab-b',
    snapshot('tab-b', [
      entry({
        sourceUrl: 'https://example.com/tab-b/photo.png',
        hash: 'hash-b',
        size: 2048,
        mimeType: 'image/png',
      }),
    ])
  );
  api.captureGetState.mockClear();
  api.captureStart.mockClear();
  api.captureStop.mockClear();
  api.captureHoverPreview.mockClear();
  api.captureHoverPreviewHide.mockClear();
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  host?.remove();
  host = null;
  tabsListeners.clear();
  captureListeners.clear();
  document.body.innerHTML = '';
});

describe('CapturePanel activity feed', () => {
  it('renders only the active tab feed and ignores background updates', async () => {
    await renderPanel();
    expect(text()).toContain('tab-a/photo.png');
    expect(text()).not.toContain('tab-b/photo.png');

    emitCapture(snapshot('tab-b', [entry({ sourceUrl: 'https://example.com/tab-b/new.png' })]));
    expect(text()).toContain('tab-a/photo.png');
    expect(text()).not.toContain('tab-b/new.png');
  });

  it('re-targets when the active tab changes', async () => {
    await renderPanel();
    emitTabs('tab-b');
    await flush();
    expect(api.captureGetState).toHaveBeenCalledWith('tab-b');
    expect(text()).toContain('tab-b/photo.png');
    expect(text()).not.toContain('tab-a/photo.png');
  });

  it('shows success, duplicate, skipped, and failed status dots', async () => {
    snapshots.set(
      'tab-a',
      snapshot('tab-a', [
        entry({ sourceUrl: 'https://example.com/a.png' }),
        entry({
          sourceUrl: 'https://example.com/b.png',
          status: 'skipped',
          reason: 'duplicate',
          duplicate: true,
          hash: 'hash-b',
        }),
        entry({
          sourceUrl: 'https://example.com/c.png',
          status: 'skipped',
          reason: 'too-small',
        }),
        entry({ sourceUrl: 'https://example.com/d.png', status: 'failed' }),
      ])
    );
    await renderPanel();
    const tones = Array.from(host!.querySelectorAll('.capture-status-dot')).map(
      (dot) => dot.className
    );
    expect(tones.filter((tone) => tone.includes('is-saved'))).toHaveLength(1);
    expect(tones.filter((tone) => tone.includes('is-duplicate'))).toHaveLength(1);
    expect(tones.filter((tone) => tone.includes('is-skipped'))).toHaveLength(1);
    expect(tones.filter((tone) => tone.includes('is-failed'))).toHaveLength(1);
    expect(host!.querySelector('.capture-status-dot.is-duplicate')?.getAttribute('title')).toBe(
      '重复'
    );
    expect(host!.querySelector('.capture-status-dot.is-skipped')?.getAttribute('title')).toBe(
      '跳过 · 尺寸太小'
    );
  });
});

describe('CapturePanel metadata expansion', () => {
  it('keeps at most one row expanded and toggles the same row closed', async () => {
    snapshots.set(
      'tab-a',
      snapshot('tab-a', [
        entry({
          sourceUrl: 'https://example.com/first.png',
          hash: 'hash-first',
          size: 1024,
          mimeType: 'image/png',
        }),
        entry({
          sourceUrl: 'https://example.com/second.png',
          hash: 'hash-second',
          size: 2048,
          mimeType: 'image/png',
        }),
      ])
    );
    await renderPanel();

    const toggles = () =>
      Array.from(host!.querySelectorAll<HTMLButtonElement>('.capture-feed-expand'));
    expect(toggles()).toHaveLength(2);

    act(() => toggles()[0].click());
    expect(host!.querySelectorAll('.capture-feed-details')).toHaveLength(1);
    expect(text()).toContain('first.png');
    expect(text()).toContain('类型');
    expect(toggles()[0].getAttribute('aria-expanded')).toBe('true');

    act(() => toggles()[1].click());
    expect(host!.querySelectorAll('.capture-feed-details')).toHaveLength(1);
    expect(toggles()[0].getAttribute('aria-expanded')).toBe('false');
    expect(toggles()[1].getAttribute('aria-expanded')).toBe('true');

    act(() => toggles()[1].click());
    expect(host!.querySelectorAll('.capture-feed-details')).toHaveLength(0);
  });
});

describe('CapturePanel hover preview', () => {
  it('requests an image preview sized to the natural dimensions', async () => {
    await renderPanel();
    const row = rowAt(0);
    hover(row);
    await flush();

    expect(api.captureHoverPreview).toHaveBeenCalledTimes(1);
    const input = api.captureHoverPreview.mock.calls[0][0];
    expect(input).toMatchObject({ width: 420, height: 315, anchorTop: 0 });
    expect(input.url).toContain('/files/hash-a');
    expect(input.error).toBeUndefined();
  });

  it('hides the preview when the pointer leaves the row', async () => {
    await renderPanel();
    const row = rowAt(0);
    hover(row);
    await flush();
    leave(row);
    expect(api.captureHoverPreviewHide).toHaveBeenCalled();
  });

  it('hides the preview when the feed scrolls', async () => {
    await renderPanel();
    hover(rowAt(0));
    await flush();
    act(() => {
      host!.querySelector('.capture-feed')!.dispatchEvent(new Event('scroll', { bubbles: true }));
    });
    expect(api.captureHoverPreviewHide).toHaveBeenCalled();
  });

  it('shows an error preview for entries without an image', async () => {
    snapshots.set(
      'tab-a',
      snapshot('tab-a', [entry({ sourceUrl: 'https://example.com/broken.png', status: 'failed' })])
    );
    await renderPanel();
    hover(rowAt(0));
    await flush();

    expect(api.captureHoverPreview).toHaveBeenCalledWith({
      error: true,
      width: 160,
      height: 120,
      anchorTop: 0,
    });
  });

  it('does not preview processing entries', async () => {
    snapshots.set(
      'tab-a',
      snapshot('tab-a', [entry({ sourceUrl: 'https://example.com/v.mp4', status: 'processing' })])
    );
    await renderPanel();
    hover(rowAt(0));
    await flush();

    expect(api.captureHoverPreview).not.toHaveBeenCalled();
    expect(api.captureHoverPreviewHide).toHaveBeenCalled();
  });
});

describe('CapturePanel toggle', () => {
  it('starts capture from the idle toggle', async () => {
    await renderPanel();
    const toggle = host!.querySelector('.capture-toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-label')).toBe('开始捕获');
    expect(toggle.getAttribute('data-active')).toBe('false');
    expect(toggle.querySelector('.capture-toggle-play')).not.toBeNull();
    expect(toggle.querySelector('.capture-toggle-stop')).not.toBeNull();
    await act(async () => {
      toggle.click();
    });
    expect(api.captureStart).toHaveBeenCalledWith('tab-a');
  });

  it('stops capture from the active toggle', async () => {
    snapshots.set('tab-a', snapshot('tab-a', [], 'active'));
    await renderPanel();
    const toggle = host!.querySelector('.capture-toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-label')).toBe('停止捕获');
    expect(toggle.getAttribute('data-active')).toBe('true');
    await act(async () => {
      toggle.click();
    });
    expect(api.captureStop).toHaveBeenCalledWith('tab-a');
  });
});
