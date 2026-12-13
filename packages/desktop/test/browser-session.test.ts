import { describe, expect, it } from 'vitest';
import { parseBrowserSession, serializeBrowserSession } from '../src/browser/session-store';

describe('browser session store', () => {
  it('serializes page and internal entries and clamps the active index', () => {
    expect(
      serializeBrowserSession(
        [
          { kind: 'page', url: 'https://example.com/a' },
          { kind: 'page', url: 'file:///tmp/x' },
          { kind: 'internal', url: 'trove://Library' },
          { kind: 'internal', url: 'https://not-internal.test/' },
          { kind: 'page', url: 'http://localhost:8080/b' },
        ],
        5
      )
    ).toEqual({
      version: 3,
      entries: [
        { kind: 'page', url: 'https://example.com/a' },
        { kind: 'internal', url: 'trove://library/' },
        { kind: 'page', url: 'http://localhost:8080/b' },
      ],
      activeIndex: 2,
    });
  });

  it('upgrades legacy page-only state', () => {
    expect(
      parseBrowserSession({
        version: 2,
        pages: ['https://a.test/', 'javascript:alert(1)', 'https://b.test/'],
        activePageIndex: 9,
      })
    ).toEqual({
      version: 3,
      entries: [
        { kind: 'page', url: 'https://a.test/' },
        { kind: 'page', url: 'https://b.test/' },
      ],
      activeIndex: 1,
    });
  });

  it('round-trips version 3 entries', () => {
    expect(
      parseBrowserSession({
        version: 3,
        entries: [
          { kind: 'internal', url: 'trove://start/' },
          { kind: 'page', url: 'https://a.test/' },
        ],
        activeIndex: 0,
      })
    ).toEqual({
      version: 3,
      entries: [
        { kind: 'internal', url: 'trove://start/' },
        { kind: 'page', url: 'https://a.test/' },
      ],
      activeIndex: 0,
    });
  });

  it('rejects malformed or empty state', () => {
    expect(parseBrowserSession(null)).toBeNull();
    expect(parseBrowserSession({ version: 3, pages: ['https://a.test/'] })).toBeNull();
    expect(parseBrowserSession({ version: 4, pages: ['https://a.test/'] })).toBeNull();
    expect(parseBrowserSession({ version: 2, pages: [] })).toBeNull();
    expect(parseBrowserSession({ version: 2, pages: ['file:///x'] })).toBeNull();
  });

  it('caps restored entries at 20', () => {
    const entries = Array.from({ length: 30 }, (_, index) => ({
      kind: 'page' as const,
      url: `https://example.com/${index}`,
    }));
    expect(serializeBrowserSession(entries, 0).entries).toHaveLength(20);
  });
});
