import { describe, expect, it } from 'vitest';
import { resolveTabTitle, tabHostOf } from '../src/browser/tab-title';

describe('tabHostOf', () => {
  it('returns the lowercased hostname without a www prefix', () => {
    expect(tabHostOf('https://WWW.Example.com/a?b=1')).toBe('example.com');
  });

  it('returns null for blank, non-web, and unparseable URLs', () => {
    expect(tabHostOf('')).toBeNull();
    expect(tabHostOf(null)).toBeNull();
    expect(tabHostOf('about:blank')).toBeNull();
    expect(tabHostOf('file:///app/static/start.html')).toBeNull();
    expect(tabHostOf('not a url')).toBeNull();
  });
});

describe('resolveTabTitle', () => {
  it('prefers a document title, including one that needs trimming', () => {
    expect(resolveTabTitle('  Example Domain  ', 'https://example.com/', '新标签页')).toBe(
      'Example Domain'
    );
  });

  it('falls back to the host when the title is empty', () => {
    expect(resolveTabTitle('', 'https://example.com/path', '新标签页')).toBe('example.com');
    expect(resolveTabTitle('   ', 'https://example.com/path', '新标签页')).toBe('example.com');
  });

  it('falls back to the new-tab label only when no host is parseable', () => {
    expect(resolveTabTitle('', 'about:blank', 'New tab')).toBe('New tab');
    expect(resolveTabTitle('', null, 'New tab')).toBe('New tab');
  });

  it('uses the failed URL for a tab showing an error page', () => {
    expect(resolveTabTitle('', 'http://unreachable.test/deep/path', 'New tab')).toBe(
      'unreachable.test'
    );
  });
});
