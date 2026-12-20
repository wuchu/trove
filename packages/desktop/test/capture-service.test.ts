import { describe, expect, it, vi } from 'vitest';
import { CaptureManager } from '../src/capture/capture-manager';
import type { CaptureSink } from '../src/capture/types';
import type { CaptureTarget } from '../src/capture/target';

function fakeTarget(url: string, id = 't1'): CaptureTarget {
  return {
    kind: 'local',
    id,
    label: 'Example',
    channel: {
      attach: async () => undefined,
      detach: async () => undefined,
      sendCommand: async () => undefined,
      onMessage: () => () => undefined,
      onDetach: () => () => undefined,
      readBody: async () => ({ bytes: Buffer.alloc(0), via: 'test' }),
    },
    fetcher: {
      getUrl: () => url,
      getTitle: () => 'Example',
      executeJavaScript: async () => undefined,
      fetch: async () => {
        throw new Error('unused');
      },
      fetchBytes: async () => Buffer.alloc(0),
      fetchRange: async () => ({ status: 206, bytes: Buffer.alloc(0) }),
    },
    getUrl: () => url,
    getTitle: () => 'Example',
  };
}

function manager(sink: CaptureSink = { save: vi.fn() }): CaptureManager {
  return new CaptureManager({
    sink,
    muxer: { mux: async () => Buffer.alloc(0) },
  });
}

describe('CaptureManager per-domain video settings', () => {
  it('applies a configured domain mode and gap fill to the session', async () => {
    const capture = manager();
    capture.setVideoCaptureByHost({
      'example.com': { mode: 'buffer-only', fillGaps: true },
    });
    await capture.start('tab-a', fakeTarget('https://example.com/watch'), 'page');
    const snapshot = capture.getSnapshot('tab-a');
    expect(snapshot?.videoMode).toBe('buffer-only');
    expect(snapshot?.gapFill).toBe(true);
    await capture.stop('tab-a');
  });

  it('keeps video off for an unconfigured host', async () => {
    const capture = manager();
    capture.setVideoCaptureByHost({
      'example.com': { mode: 'buffer-only', fillGaps: true },
    });
    await capture.start('tab-a', fakeTarget('https://other.test/watch'), 'page');
    const snapshot = capture.getSnapshot('tab-a');
    expect(snapshot?.videoMode).toBe('off');
    expect(snapshot?.gapFill).toBe(false);
    await capture.stop('tab-a');
  });

  it('resolves gap fill per domain for concurrent sessions', async () => {
    const capture = manager();
    capture.setVideoCaptureByHost({
      'a.test': { mode: 'buffer-only', fillGaps: true },
      'b.test': { mode: 're-download', fillGaps: false },
    });
    await capture.start('tab-a', fakeTarget('https://a.test/watch', 'view-a'), 'page');
    await capture.start('tab-b', fakeTarget('https://b.test/watch', 'view-b'), 'page');
    expect(capture.getSnapshot('tab-a')?.gapFill).toBe(true);
    expect(capture.getSnapshot('tab-b')?.gapFill).toBe(false);
    expect(capture.getSnapshot('tab-b')?.videoMode).toBe('re-download');
    await capture.stopAll();
  });

  it('applies changed settings to the next session', async () => {
    const capture = manager();
    capture.setVideoCaptureByHost({ 'example.com': { mode: 'buffer-only', fillGaps: false } });
    await capture.start('tab-a', fakeTarget('https://example.com/watch'), 'page');
    await capture.stop('tab-a');
    capture.setVideoCaptureByHost({ 'example.com': { mode: 're-download', fillGaps: true } });
    await capture.start('tab-a', fakeTarget('https://example.com/watch'), 'page');
    expect(capture.getSnapshot('tab-a')?.videoMode).toBe('re-download');
    expect(capture.getSnapshot('tab-a')?.gapFill).toBe(true);
    await capture.stop('tab-a');
  });
});

describe('CaptureManager pointer saves and activity feed', () => {
  const dataUrl = 'data:image/png;base64,AAAA';

  it('records a pointer save in the feed without starting a session', async () => {
    const save = vi.fn(async ({ mimeType }: { mimeType: string }) => ({
      hash: 'h1',
      size: 3,
      mimeType,
      path: '/tmp/h1.png',
      duplicate: false,
    }));
    const capture = manager({ save });
    const result = await capture.savePointerSource(
      'tab-a',
      fakeTarget('https://example.com/page'),
      {
        id: 'pointer:1',
        kind: 'img',
        url: dataUrl,
        pageUrl: 'https://example.com/page',
      }
    );

    expect(result.saved).toBe(1);
    const snapshot = capture.getSnapshot('tab-a');
    expect(snapshot?.status).toBe('idle');
    expect(snapshot?.activity).toHaveLength(1);
    expect(snapshot?.activity[0]).toMatchObject({
      status: 'saved',
      sourceUrl: 'data:[redacted]',
      hash: 'h1',
      pageUrl: 'https://example.com/page',
    });
    expect(snapshot?.counters.saved).toBe(0);
    expect(snapshot?.events).toHaveLength(0);
    expect(snapshot?.recentItems).toHaveLength(0);
  });

  it('marks a duplicate pointer save as skipped with the duplicate reason', async () => {
    const save = vi.fn(async ({ mimeType }: { mimeType: string }) => ({
      hash: 'h1',
      size: 3,
      mimeType,
      path: '/tmp/h1.png',
      duplicate: true,
    }));
    const capture = manager({ save });
    await capture.savePointerSource('tab-a', fakeTarget('https://example.com/page'), {
      id: 'pointer:1',
      kind: 'img',
      url: dataUrl,
      pageUrl: 'https://example.com/page',
    });

    expect(capture.getSnapshot('tab-a')?.activity[0]).toMatchObject({
      status: 'skipped',
      reason: 'duplicate',
      duplicate: true,
    });
  });

  it('marks a failed pointer save as failed', async () => {
    const save = vi.fn(async () => {
      throw new Error('disk full');
    });
    const capture = manager({ save });
    await capture.savePointerSource('tab-a', fakeTarget('https://example.com/page'), {
      id: 'pointer:1',
      kind: 'img',
      url: dataUrl,
      pageUrl: 'https://example.com/page',
    });

    expect(capture.getSnapshot('tab-a')?.activity[0]).toMatchObject({ status: 'failed' });
  });

  it('keeps pointer-save feeds tab-scoped and clears them on dispose', async () => {
    const save = vi.fn(async ({ mimeType }: { mimeType: string }) => ({
      hash: `h-${Math.random()}`,
      size: 3,
      mimeType,
      path: '/tmp/h.png',
      duplicate: false,
    }));
    const capture = manager({ save });
    await capture.savePointerSource('tab-a', fakeTarget('https://example.com/a'), {
      id: 'pointer:a',
      kind: 'img',
      url: dataUrl,
      pageUrl: 'https://example.com/a',
    });
    await capture.savePointerSource('tab-b', fakeTarget('https://example.com/b'), {
      id: 'pointer:b',
      kind: 'img',
      url: dataUrl,
      pageUrl: 'https://example.com/b',
    });

    expect(capture.getSnapshot('tab-a')?.activity).toHaveLength(1);
    expect(capture.getSnapshot('tab-b')?.activity).toHaveLength(1);

    await capture.dispose('tab-a');
    expect(capture.getSnapshot('tab-a')).toBeNull();
    expect(capture.getSnapshot('tab-b')?.activity).toHaveLength(1);
  });
});

describe('CaptureManager per-tab sessions', () => {
  it('runs sessions concurrently and stops only the requested tab', async () => {
    const capture = manager();
    await capture.start('tab-a', fakeTarget('https://example.com/a', 'view-a'), 'page');
    await capture.start('tab-b', fakeTarget('https://example.com/b', 'view-b'), 'page');

    expect(capture.isCapturing('tab-a')).toBe(true);
    expect(capture.isCapturing('tab-b')).toBe(true);
    expect(capture.capturingTabIds().sort()).toEqual(['tab-a', 'tab-b']);

    await capture.stop('tab-a');
    expect(capture.isCapturing('tab-a')).toBe(false);
    expect(capture.isCapturing('tab-b')).toBe(true);
    expect(capture.getSnapshot('tab-a')?.status).toBe('stopped');
    expect(capture.getSnapshot('tab-b')?.status).toBe('active');
    await capture.stopAll();
  });

  it('is idempotent for a tab that is already capturing', async () => {
    const capture = manager();
    const target = fakeTarget('https://example.com/watch', 'view-a');
    await capture.start('tab-a', target, 'page');
    const before = capture.getSnapshot('tab-a');
    await capture.start('tab-a', target, 'page');
    const after = capture.getSnapshot('tab-a');
    expect(after?.startedAt).toBe(before?.startedAt);
    await capture.stopAll();
  });

  it('discards a tab runner and its snapshot on dispose', async () => {
    const capture = manager();
    await capture.start('tab-a', fakeTarget('https://example.com/a', 'view-a'), 'page');
    await capture.dispose('tab-a');
    expect(capture.getSnapshot('tab-a')).toBeNull();
    expect(capture.capturingTabIds()).toEqual([]);
  });

  it('attributes state callbacks to their owning tab', async () => {
    const snapshots: string[] = [];
    const capture = new CaptureManager({
      sink: { save: vi.fn() },
      muxer: { mux: async () => Buffer.alloc(0) },
      onState: (snapshot) => snapshots.push(`${snapshot.tabId}:${snapshot.status}`),
    });
    await capture.start('tab-a', fakeTarget('https://example.com/a', 'view-a'), 'page');
    await capture.start('tab-b', fakeTarget('https://example.com/b', 'view-b'), 'page');
    expect(snapshots).toContain('tab-a:active');
    expect(snapshots).toContain('tab-b:active');
    await capture.stopAll();
  });
});
