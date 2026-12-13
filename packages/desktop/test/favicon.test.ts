import { describe, expect, it, vi } from 'vitest';
import { FaviconCache, isFetchableIconUrl, pickFaviconCandidate } from '../src/browser/favicon';

describe('pickFaviconCandidate', () => {
  it('takes the first declared fetchable icon', () => {
    expect(pickFaviconCandidate(['https://a.test/icon.png', 'https://b.test/icon.ico'])).toBe(
      'https://a.test/icon.png'
    );
  });

  it('skips candidates the fetcher cannot retrieve', () => {
    expect(
      pickFaviconCandidate([
        'data:image/png;base64,AAAA',
        'file:///tmp/i.png',
        'https://a.test/i.svg',
      ])
    ).toBe('https://a.test/i.svg');
  });

  it('returns null when nothing is declared or usable', () => {
    expect(pickFaviconCandidate([])).toBeNull();
    expect(pickFaviconCandidate(undefined)).toBeNull();
    expect(pickFaviconCandidate(['javascript:alert(1)'])).toBeNull();
  });
});

describe('isFetchableIconUrl', () => {
  it('accepts only absolute http(s) URLs', () => {
    expect(isFetchableIconUrl('https://a.test/i.png')).toBe(true);
    expect(isFetchableIconUrl('http://a.test/i.png')).toBe(true);
    expect(isFetchableIconUrl('//a.test/i.png')).toBe(false);
    expect(isFetchableIconUrl('icon.png')).toBe(false);
    expect(isFetchableIconUrl('')).toBe(false);
    expect(isFetchableIconUrl(42)).toBe(false);
  });
});

describe('FaviconCache', () => {
  it('fetches once and serves later reads from the cache', async () => {
    const fetchIcon = vi.fn(async () => 'data:image/png;base600,AAA');
    const cache = new FaviconCache(fetchIcon);

    expect(await cache.resolve('https://a.test/i.png')).toBe('data:image/png;base600,AAA');
    expect(await cache.resolve('https://a.test/i.png')).toBe('data:image/png;base600,AAA');
    expect(fetchIcon).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent reads for the same icon', async () => {
    let release: ((value: string) => void) | null = null;
    const fetchIcon = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        })
    );
    const cache = new FaviconCache(fetchIcon);

    const first = cache.resolve('https://a.test/i.png');
    const second = cache.resolve('https://a.test/i.png');
    release!('data:image/png;base600,AAA');

    expect(await first).toBe(await second);
    expect(fetchIcon).toHaveBeenCalledTimes(1);
  });

  it('tombstones a failed fetch instead of retrying it', async () => {
    const fetchIcon = vi.fn(async () => null);
    const cache = new FaviconCache(fetchIcon);

    expect(await cache.resolve('https://a.test/gone.png')).toBeNull();
    expect(await cache.resolve('https://a.test/gone.png')).toBeNull();
    expect(fetchIcon).toHaveBeenCalledTimes(1);
  });

  it('tombstones a rejected fetch', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetchIcon = vi.fn(async () => {
      throw new Error('ECONNRESET');
    });
    const cache = new FaviconCache(fetchIcon);

    expect(await cache.resolve('https://a.test/i.png')).toBeNull();
    expect(await cache.resolve('https://a.test/i.png')).toBeNull();
    expect(fetchIcon).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('evicts the least recently read icon', async () => {
    const fetchIcon = vi.fn(async (url: string) => `data:,${url}`);
    const cache = new FaviconCache(fetchIcon, 2);

    await cache.resolve('https://a.test/1.png');
    await cache.resolve('https://a.test/2.png');
    // Reading 1 again makes 2 the least recently used entry.
    await cache.resolve('https://a.test/1.png');
    expect(cache.size).toBe(2);

    await cache.resolve('https://a.test/3.png');
    expect(cache.size).toBe(2);

    await cache.resolve('https://a.test/1.png');
    await cache.resolve('https://a.test/3.png');
    expect(fetchIcon).toHaveBeenCalledTimes(3);
  });

  it('resolves null for unusable and empty URLs without fetching', async () => {
    const fetchIcon = vi.fn(async () => 'data:,x');
    const cache = new FaviconCache(fetchIcon);

    expect(await cache.resolve(null)).toBeNull();
    expect(await cache.resolve('file:///tmp/i.png')).toBeNull();
    expect(fetchIcon).not.toHaveBeenCalled();
  });

  it('clears cached and in-flight state', async () => {
    const fetchIcon = vi.fn(async () => 'data:,x');
    const cache = new FaviconCache(fetchIcon);

    await cache.resolve('https://a.test/i.png');
    cache.clear();
    expect(cache.size).toBe(0);

    await cache.resolve('https://a.test/i.png');
    expect(fetchIcon).toHaveBeenCalledTimes(2);
  });
});
