// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSessionSnapshot, TabsState } from '../src/bridge/types';
import { makeTab } from './tab-state-fixture';

type Listener<T> = (value: T) => void;

const tabsListeners = new Set<Listener<TabsState>>();
const captureListeners = new Set<Listener<CaptureSessionSnapshot>>();
const snapshots = new Map<string, CaptureSessionSnapshot>();
const pendingObservers: Array<{ callback: IntersectionObserverCallback; target: Element }> = [];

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

function snapshot(
  tabId: string,
  recentItems: CaptureSessionSnapshot['recentItems'] = []
): CaptureSessionSnapshot {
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
    gapFill: true,
    counters: counters(),
    events: [],
    recentItems,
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
  captureSetVideoMode: vi.fn(async () => ({ ok: true })),
  captureSetGapFill: vi.fn(async () => ({ ok: true })),
  captureScan: vi.fn(async () => ({ ok: true, result: { candidates: [], totalFound: 0 } })),
  captureSaveCandidates: vi.fn(async () => ({ ok: true, result: {} })),
  capturePreviewCandidate: vi.fn(
    async (_input: { tabId: string; url: string; pageUrl?: string }) => ({
      ok: true,
      dataUrl: 'data:image/png;base64,AAAA',
    })
  ),
  backendGetInfo: vi.fn(async () => ({ httpBaseUrl: 'http://localhost:18766' })),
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

async function scan(): Promise<void> {
  const button = Array.from(host!.querySelectorAll('button')).find((node) =>
    node.textContent?.includes('抓取本页')
  );
  await act(async () => {
    button?.click();
  });
  await flush();
}

function showCandidates(): void {
  const pending = pendingObservers.splice(0);
  act(() => {
    for (const { callback, target } of pending) {
      callback(
        [{ isIntersecting: true, target } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    }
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
  class IntersectionObserverStub {
    root = null;
    rootMargin = '';
    thresholds = [];
    constructor(private readonly callback: IntersectionObserverCallback) {}
    observe(target: Element) {
      pendingObservers.push({ callback: this.callback, target });
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver =
    IntersectionObserverStub;

  snapshots.clear();
  snapshots.set('tab-a', snapshot('tab-a'));
  snapshots.set('tab-b', snapshot('tab-b'));
  pendingObservers.length = 0;
  api.captureScan.mockReset();
  api.captureScan.mockImplementation(async () => ({
    ok: true,
    result: { candidates: [], totalFound: 0 },
  }));
  api.capturePreviewCandidate.mockClear();
  api.backendGetInfo.mockClear();
  api.backendGetInfo.mockImplementation(async () => ({ httpBaseUrl: 'http://localhost:18766' }));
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

const ITEM_A = {
  hash: 'aaaaaaaaaaaaaaaa',
  mimeType: 'image/png',
  size: 2048,
  capturedAt: '2026-12-13T00:00:02.000Z',
};

const ITEM_B = {
  hash: 'bbbbbbbbbbbbbbbb',
  mimeType: 'video/mp4',
  size: 5 * 1024 * 1024,
  capturedAt: '2026-12-13T00:00:01.000Z',
  duplicate: true,
};

describe('CapturePanel recent saves', () => {
  it('renders thumbnails newest first and marks duplicates', async () => {
    snapshots.set('tab-a', snapshot('tab-a', [ITEM_A, ITEM_B]));
    await renderPanel();

    const tiles = host!.querySelectorAll<HTMLButtonElement>('.capture-recent-item');
    expect(tiles.length).toBe(2);
    const sources = Array.from(tiles).map((tile) => tile.querySelector('img')?.getAttribute('src'));
    expect(sources[0]).toContain('/files/aaaaaaaaaaaaaaaa/thumbnail?size=large');
    expect(sources[1]).toContain('/files/bbbbbbbbbbbbbbbb/thumbnail?size=large');
    expect(tiles[1].textContent).toContain('重复');
    expect(tiles[0].textContent).not.toContain('重复');
  });

  it('uses the refreshed backend base for thumbnails', async () => {
    api.backendGetInfo.mockImplementation(async () => ({ httpBaseUrl: 'http://127.0.0.1:19999' }));
    snapshots.set('tab-a', snapshot('tab-a', [ITEM_A]));
    await renderPanel();

    const src = host!.querySelector('.capture-recent-item img')?.getAttribute('src');
    expect(src).toContain('http://127.0.0.1:19999/files/aaaaaaaaaaaaaaaa/thumbnail');
  });

  it('shows an empty state when nothing was captured', async () => {
    await renderPanel();
    expect(text()).toContain('抓到的内容会在这里显示预览');
  });

  it('keeps the gallery scoped to the active tab', async () => {
    snapshots.set('tab-a', snapshot('tab-a', [ITEM_A]));
    snapshots.set('tab-b', snapshot('tab-b', [ITEM_B]));
    await renderPanel();
    expect(host!.querySelector('.capture-recent-item img')?.getAttribute('src')).toContain(
      'aaaaaaaaaaaaaaaa'
    );

    emitTabs('tab-b');
    await flush();
    expect(host!.querySelector('.capture-recent-item img')?.getAttribute('src')).toContain(
      'bbbbbbbbbbbbbbbb'
    );
    expect(host!.querySelector('.capture-recent-item img')?.getAttribute('src')).not.toContain(
      'aaaaaaaaaaaaaaaa'
    );
  });
});

describe('CapturePanel in-panel preview', () => {
  it('opens an image preview and closes it with Escape', async () => {
    snapshots.set('tab-a', snapshot('tab-a', [ITEM_A]));
    await renderPanel();

    await act(async () => {
      host!.querySelector<HTMLButtonElement>('.capture-recent-item')?.click();
    });
    const overlay = host!.querySelector('.capture-preview-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay!.querySelector('img')?.getAttribute('src')).toContain('/files/aaaaaaaaaaaaaaaa');
    expect(api.tabsGetState).toHaveBeenCalled();
    const callsBefore = api.captureGetState.mock.calls.length;

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(host!.querySelector('.capture-preview-overlay')).toBeNull();
    expect(api.captureGetState.mock.calls.length).toBe(callsBefore);
  });

  it('opens a video preview with the thumbnail as poster', async () => {
    snapshots.set('tab-a', snapshot('tab-a', [ITEM_B]));
    await renderPanel();

    await act(async () => {
      host!.querySelector<HTMLButtonElement>('.capture-recent-item')?.click();
    });
    const video = host!.querySelector('.capture-preview-overlay video');
    expect(video?.getAttribute('src')).toContain('/files/bbbbbbbbbbbbbbbb');
    expect(video?.getAttribute('poster')).toContain('/thumbnail?size=large');
  });
});

describe('CapturePanel candidate thumbnails', () => {
  const CANDIDATE_A = {
    id: 'img-a',
    kind: 'img',
    url: 'https://cdn.test/a.png',
    pageUrl: 'https://example.com/tab-a',
  };
  const CANDIDATE_B = {
    id: 'img-b',
    kind: 'img',
    url: 'https://cdn.test/b.png',
    pageUrl: 'https://example.com/tab-a',
  };

  it('only requests previews once a row becomes visible', async () => {
    api.captureScan.mockImplementation(async () => ({
      ok: true,
      result: { candidates: [CANDIDATE_A, CANDIDATE_B], totalFound: 2 },
    }));
    await renderPanel();
    await scan();

    expect(api.capturePreviewCandidate).not.toHaveBeenCalled();
    showCandidates();
    await flush();

    expect(api.capturePreviewCandidate).toHaveBeenCalledTimes(2);
    expect(api.capturePreviewCandidate).toHaveBeenCalledWith({
      tabId: 'tab-a',
      url: CANDIDATE_A.url,
      pageUrl: CANDIDATE_A.pageUrl,
    });
    expect(host!.querySelectorAll('.candidate-thumb img').length).toBe(2);
  });

  it('re-requests previews after a rescan', async () => {
    api.captureScan.mockImplementation(async () => ({
      ok: true,
      result: { candidates: [CANDIDATE_A], totalFound: 1 },
    }));
    await renderPanel();
    await scan();
    showCandidates();
    await flush();
    expect(api.capturePreviewCandidate).toHaveBeenCalledTimes(1);

    await scan();
    showCandidates();
    await flush();
    expect(api.capturePreviewCandidate).toHaveBeenCalledTimes(2);
  });

  it('renders data URLs directly and falls back for blob sources', async () => {
    api.captureScan.mockImplementation(async () => ({
      ok: true,
      result: {
        candidates: [
          {
            id: 'img-data',
            kind: 'img',
            url: 'data:image/png;base64,BBBB',
            pageUrl: 'https://example.com/tab-a',
          },
          {
            id: 'img-blob',
            kind: 'img',
            url: 'blob:https://example.com/abc',
            pageUrl: 'https://example.com/tab-a',
          },
        ],
        totalFound: 2,
      },
    }));
    await renderPanel();
    await scan();
    showCandidates();
    await flush();

    expect(api.capturePreviewCandidate).not.toHaveBeenCalled();
    expect(host!.querySelector('.candidate-thumb img')?.getAttribute('src')).toBe(
      'data:image/png;base64,BBBB'
    );
    expect(host!.querySelector('.candidate-thumb-icon')?.textContent).toBe('IMG');
  });

  it('shows a skeleton while loading then falls back on failure', async () => {
    let resolvePreview: ((value: { ok: boolean; error: string }) => void) | null = null;
    api.capturePreviewCandidate.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePreview = resolve;
        })
    );
    api.captureScan.mockImplementation(async () => ({
      ok: true,
      result: { candidates: [CANDIDATE_A], totalFound: 1 },
    }));
    await renderPanel();
    await scan();
    showCandidates();
    await flush();

    expect(host!.querySelector('.candidate-thumb-skeleton')).not.toBeNull();
    await act(async () => {
      resolvePreview?.({ ok: false, error: 'network' });
    });
    await flush();

    expect(host!.querySelector('.candidate-thumb-skeleton')).toBeNull();
    expect(host!.querySelector('.candidate-thumb-icon')?.textContent).toBe('IMG');
  });
});
