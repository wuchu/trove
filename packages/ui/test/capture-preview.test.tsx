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

function counters() {
  return {
    saved: 0,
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

function snapshot(tabId: string, activity: ActivityEntry[] = []): CaptureSessionSnapshot {
  return {
    tabId,
    status: 'active',
    startedAt: '2026-12-13T00:00:00.000Z',
    stoppedAt: null,
    errorReason: null,
    pageUrl: `https://example.com/${tabId}`,
    view: 'page',
    target: 'local',
    targetId: `view-${tabId}`,
    targetLabel: tabId,
    videoMode: 'off',
    gapFill: false,
    counters: counters(),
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
  captureHoverPreview: vi.fn(async () => ({ ok: true })),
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
  snapshots.set('tab-a', snapshot('tab-a'));
  snapshots.set('tab-b', snapshot('tab-b'));
  api.backendGetInfo.mockReset();
  api.backendGetInfo.mockImplementation(async () => ({ httpBaseUrl: 'http://localhost:18766' }));
  api.capturePanelSetWidth.mockClear();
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

const IMAGE_ITEM = entry({
  sourceUrl: 'https://example.com/photo.png',
  hash: 'aaaaaaaaaaaaaaaa',
  size: 2048,
  mimeType: 'image/png',
  width: 800,
  height: 600,
});

const VIDEO_ITEM = entry({
  sourceUrl: 'https://example.com/clip.mp4',
  hash: 'bbbbbbbbbbbbbbbb',
  size: 5 * 1024 * 1024,
  mimeType: 'video/mp4',
});

describe('CapturePanel feed media', () => {
  it('uses the backend base for small thumbnails', async () => {
    snapshots.set('tab-a', snapshot('tab-a', [IMAGE_ITEM, VIDEO_ITEM]));
    await renderPanel();

    const rows = host!.querySelectorAll('.capture-feed-row');
    expect(rows.length).toBe(2);
    const sources = Array.from(rows).map((row) => row.querySelector('img')?.getAttribute('src'));
    expect(sources[0]).toContain('localhost:18766/files/aaaaaaaaaaaaaaaa/thumbnail?size=small');
    expect(sources[1]).toContain('localhost:18766/files/bbbbbbbbbbbbbbbb/thumbnail?size=small');
  });

  it('uses the refreshed backend base for thumbnails', async () => {
    api.backendGetInfo.mockImplementation(async () => ({ httpBaseUrl: 'http://127.0.0.1:19999' }));
    snapshots.set('tab-a', snapshot('tab-a', [IMAGE_ITEM]));
    await renderPanel();

    const source = host!.querySelector('.capture-feed-row img')?.getAttribute('src');
    expect(source).toContain('127.0.0.1:19999/files/aaaaaaaaaaaaaaaa/thumbnail?size=small');
  });

  it('uses the existing file thumbnail for duplicate entries', async () => {
    snapshots.set(
      'tab-a',
      snapshot('tab-a', [
        entry({
          status: 'skipped',
          reason: 'duplicate',
          duplicate: true,
          sourceUrl: 'https://example.com/dup.png',
          hash: 'cccccccccccccccc',
          mimeType: 'image/png',
        }),
      ])
    );
    await renderPanel();
    expect(host!.querySelector('.capture-status-dot.is-duplicate')).not.toBeNull();
    const thumb = host!.querySelector('.capture-feed-row img');
    expect(thumb?.getAttribute('src')).toContain('/files/cccccccccccccccc/thumbnail?size=small');
  });

  it('shows skipped image sources as feed thumbnails', async () => {
    snapshots.set(
      'tab-a',
      snapshot('tab-a', [
        entry({
          status: 'skipped',
          reason: 'too-small',
          sourceUrl: 'https://example.com/tiny.png',
          width: 32,
          height: 32,
        }),
      ])
    );
    await renderPanel();
    const thumb = host!.querySelector('.capture-feed-row img');
    expect(thumb?.getAttribute('src')).toBe('https://example.com/tiny.png');
    expect(host!.querySelector('.capture-status-dot.is-skipped')?.getAttribute('title')).toBe(
      '跳过 · 尺寸太小'
    );
  });

  it('shows an empty state when nothing was captured', async () => {
    await renderPanel();
    expect(text()).toContain('抓到的内容会在这里显示');
  });

  it('renders no bottom detail pane', async () => {
    snapshots.set('tab-a', snapshot('tab-a', [IMAGE_ITEM]));
    await renderPanel();
    expect(host!.querySelector('.capture-detail')).toBeNull();
    expect(host!.querySelector('.capture-detail-pane')).toBeNull();
  });
});

describe('CapturePanel header and divider', () => {
  it('shows the active page domain with one toggle and no status text', async () => {
    await renderPanel();

    const header = host!.querySelector('#capture > .capture-header');
    expect(header).not.toBeNull();
    const headerText = header!.textContent?.replace(/\s+/g, '') ?? '';
    expect(headerText).toContain('example.com');
    expect(headerText).not.toContain('捕获中');
    expect(headerText).not.toContain('已停止');
    expect(header!.querySelectorAll('button.capture-toggle').length).toBe(1);
  });

  it('falls back to the generic title for internal tabs', async () => {
    await renderPanel();
    act(() => {
      const state: TabsState = {
        activeTabId: 'tab-a',
        tabs: [
          makeTab({
            id: 'tab-a',
            kind: 'internal',
            url: 'trove://library/',
            active: true,
            capturing: false,
          }),
        ],
      };
      for (const listener of tabsListeners) listener(state);
    });
    await flush();
    const headerText = host!.querySelector('.capture-header')?.textContent ?? '';
    expect(headerText).toContain('捕获');
    expect(headerText).not.toContain('trove://');
  });

  it('resets the panel width when the divider is double-clicked', async () => {
    await renderPanel();

    const divider = host!.querySelector('.capture-resizer');
    expect(divider).not.toBeNull();
    expect(divider!.getAttribute('role')).toBe('separator');
    act(() => {
      divider!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

    expect(api.capturePanelSetWidth).toHaveBeenCalledWith(320, true);
  });
});
