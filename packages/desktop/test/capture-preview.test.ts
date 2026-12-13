import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageFetcher } from '../src/capture/target';

const electronMock = vi.hoisted(() => ({ createFromBuffer: vi.fn() }));

vi.mock('electron', () => ({ nativeImage: { createFromBuffer: electronMock.createFromBuffer } }));

const { CandidatePreviewService, normalizePreviewUrl } = await import('../src/capture/preview');

type FakeImage = {
  isEmpty(): boolean;
  getSize(): { width: number; height: number };
  resize(options: { width?: number; height?: number }): FakeImage;
  toPNG(): Buffer;
};

function fakeImage(width = 64, height = 64): FakeImage {
  return {
    isEmpty: () => false,
    getSize: () => ({ width, height }),
    resize: (options) => fakeImage(options.width ?? width, options.height ?? height),
    toPNG: () => Buffer.from('png-bytes'),
  };
}

function fetcherWith(
  fetchBytes: (url: string, options: { headers?: Record<string, string> }) => Promise<Buffer>
): PageFetcher {
  return {
    getUrl: () => 'https://page.test/',
    getTitle: () => 'Page',
    executeJavaScript: async () => undefined,
    fetch: async () => {
      throw new Error('unused');
    },
    fetchBytes,
    fetchRange: async () => ({ status: 206, bytes: Buffer.alloc(0) }),
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

beforeEach(() => {
  electronMock.createFromBuffer.mockReset();
  electronMock.createFromBuffer.mockImplementation(() => fakeImage());
});

describe('normalizePreviewUrl', () => {
  it('accepts only absolute http(s) URLs', () => {
    expect(normalizePreviewUrl('https://cdn.test/a.png')).toBe('https://cdn.test/a.png');
    expect(normalizePreviewUrl('http://cdn.test/a.png')).toBe('http://cdn.test/a.png');
    expect(normalizePreviewUrl('data:image/png;base64,AAAA')).toBeNull();
    expect(normalizePreviewUrl('blob:https://page.test/abc')).toBeNull();
    expect(normalizePreviewUrl('file:///tmp/a.png')).toBeNull();
    expect(normalizePreviewUrl('//cdn.test/a.png')).toBeNull();
    expect(normalizePreviewUrl('a.png')).toBeNull();
    expect(normalizePreviewUrl(42)).toBeNull();
    expect(normalizePreviewUrl(`https://cdn.test/${'a'.repeat(5000)}`)).toBeNull();
  });
});

describe('CandidatePreviewService', () => {
  it('fetches once and serves later reads from the cache', async () => {
    const fetchBytes = vi.fn(async () => Buffer.from('raw'));
    const service = new CandidatePreviewService();
    const fetcher = fetcherWith(fetchBytes);

    const first = await service.get(fetcher, { tabId: 't1', url: 'https://cdn.test/a.png' });
    const second = await service.get(fetcher, { tabId: 't1', url: 'https://cdn.test/a.png' });

    expect(fetchBytes).toHaveBeenCalledTimes(1);
    expect(first.ok).toBe(true);
    expect(second).toEqual(first);
  });

  it('merges concurrent requests for the same URL', async () => {
    let release: (() => void) | null = null;
    const fetchBytes = vi.fn(
      () =>
        new Promise<Buffer>((resolve) => {
          release = () => resolve(Buffer.from('raw'));
        })
    );
    const service = new CandidatePreviewService();
    const fetcher = fetcherWith(fetchBytes);

    const first = service.get(fetcher, { tabId: 't1', url: 'https://cdn.test/a.png' });
    const second = service.get(fetcher, { tabId: 't1', url: 'https://cdn.test/a.png' });
    await delay(0);
    release?.();

    const [a, b] = await Promise.all([first, second]);
    expect(fetchBytes).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it('sends the page origin as referrer', async () => {
    const fetchBytes = vi.fn(async () => Buffer.from('raw'));
    const service = new CandidatePreviewService();

    await service.get(fetcherWith(fetchBytes), {
      tabId: 't1',
      url: 'https://cdn.test/a.png',
      pageUrl: 'https://site.test/articles/1?ref=x',
    });

    expect(fetchBytes).toHaveBeenCalledWith(
      'https://cdn.test/a.png',
      expect.objectContaining({ headers: { Referer: 'https://site.test/' } })
    );
  });

  it('reports oversized sources without caching them', async () => {
    const fetchBytes = vi.fn(async () => {
      throw new Error('too-large');
    });
    const service = new CandidatePreviewService();
    const fetcher = fetcherWith(fetchBytes);

    const result = await service.get(fetcher, { tabId: 't1', url: 'https://cdn.test/big.png' });
    expect(result).toEqual({ ok: false, error: 'too-large' });

    await service.get(fetcher, { tabId: 't1', url: 'https://cdn.test/big.png' });
    expect(fetchBytes).toHaveBeenCalledTimes(2);
  });

  it('maps aborts to a timeout error', async () => {
    const service = new CandidatePreviewService();
    const result = await service.get(
      fetcherWith(async () => {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }),
      { tabId: 't1', url: 'https://cdn.test/slow.png' }
    );

    expect(result).toEqual({ ok: false, error: 'timeout' });
  });

  it('rejects undecodable bytes', async () => {
    electronMock.createFromBuffer.mockImplementation(() => ({ isEmpty: () => true }));
    const service = new CandidatePreviewService();
    const result = await service.get(
      fetcherWith(async () => Buffer.from('not-an-image')),
      { tabId: 't1', url: 'https://cdn.test/a.png' }
    );

    expect(result).toEqual({ ok: false, error: 'invalid-image' });
  });

  it('downscales large images by the longest edge', async () => {
    const resize = vi.fn((options: { width?: number; height?: number }) =>
      fakeImage(options.width ?? 192, options.height ?? 96)
    );
    electronMock.createFromBuffer.mockImplementation(() => ({
      isEmpty: () => false,
      getSize: () => ({ width: 400, height: 200 }),
      resize,
      toPNG: () => Buffer.from('png-bytes'),
    }));
    const service = new CandidatePreviewService();

    const result = await service.get(
      fetcherWith(async () => Buffer.from('raw')),
      { tabId: 't1', url: 'https://cdn.test/a.png' }
    );

    expect(result.ok).toBe(true);
    expect(resize).toHaveBeenCalledWith({ width: 192 });
  });

  it('limits concurrent retrieval per tab', async () => {
    let active = 0;
    let peak = 0;
    const fetchBytes = vi.fn(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await delay(5);
      active -= 1;
      return Buffer.from('raw');
    });
    const service = new CandidatePreviewService();

    await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        service.get(fetcherWith(fetchBytes), {
          tabId: 't1',
          url: `https://cdn.test/${index}.png`,
        })
      )
    );

    expect(peak).toBeLessThanOrEqual(4);
  });

  it('rejects non-http sources and missing tabs without fetching', async () => {
    const fetchBytes = vi.fn(async () => Buffer.from('raw'));
    const service = new CandidatePreviewService();
    const fetcher = fetcherWith(fetchBytes);

    await expect(
      service.get(fetcher, { tabId: 't1', url: 'blob:https://page.test/abc' })
    ).resolves.toEqual({ ok: false, error: 'invalid-url' });
    await expect(
      service.get(fetcher, { tabId: '', url: 'https://cdn.test/a.png' })
    ).resolves.toEqual({ ok: false, error: 'invalid-tab' });
    expect(fetchBytes).not.toHaveBeenCalled();
  });
});
