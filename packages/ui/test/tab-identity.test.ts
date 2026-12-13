import { describe, expect, it } from 'vitest';
import { isPlaceholderPageUrl, tabHostOf, tabIdentityTile } from '../src/shell/tab-identity';

describe('tabHostOf', () => {
  it('returns the lowercased hostname', () => {
    expect(tabHostOf('https://Example.COM/Path?a=1')).toBe('example.com');
  });

  it('strips a www prefix', () => {
    expect(tabHostOf('https://www.example.com/')).toBe('example.com');
  });

  it('keeps subdomains distinct', () => {
    expect(tabHostOf('https://cdn.example.com/i.png')).toBe('cdn.example.com');
  });

  it('returns null for empty, unparseable, and hostless URLs', () => {
    expect(tabHostOf('')).toBeNull();
    expect(tabHostOf(null)).toBeNull();
    expect(tabHostOf(undefined)).toBeNull();
    expect(tabHostOf('not a url')).toBeNull();
    expect(tabHostOf('about:blank')).toBeNull();
  });
});

describe('isPlaceholderPageUrl', () => {
  it('treats blank, missing, and bundled UI pages as placeholders', () => {
    expect(isPlaceholderPageUrl('about:blank')).toBe(true);
    expect(isPlaceholderPageUrl('')).toBe(true);
    expect(isPlaceholderPageUrl(null)).toBe(true);
    expect(isPlaceholderPageUrl('file:///app/pages/start.html')).toBe(true);
  });

  it('treats a real web page as a site', () => {
    expect(isPlaceholderPageUrl('https://example.com/')).toBe(false);
  });
});

describe('tabIdentityTile', () => {
  it('derives the tile from the first host character', () => {
    expect(tabIdentityTile('https://mozilla.org/')?.letter).toBe('M');
  });

  it('is stable for repeated calls on the same host', () => {
    const first = tabIdentityTile('https://example.com/a');
    const second = tabIdentityTile('https://example.com/b');
    expect(first).toEqual(second);
  });

  it('ignores the www prefix when deriving the tile', () => {
    expect(tabIdentityTile('https://www.example.com/')).toEqual(
      tabIdentityTile('https://example.com/')
    );
  });

  it('separates different hosts into different hues', () => {
    const hues = new Set(
      ['github.com', 'stackoverflow.com', 'wikipedia.org', 'archive.org'].map(
        (host) => tabIdentityTile(`https://${host}/`)?.hue
      )
    );
    expect(hues.size).toBeGreaterThan(1);
  });

  it('returns null for the start page and for non-alphanumeric hosts', () => {
    expect(tabIdentityTile('about:blank')).toBeNull();
    expect(tabIdentityTile('file:///app/pages/start.html')).toBeNull();
    expect(tabIdentityTile('https://--odd.test/')).toBeNull();
  });
});
