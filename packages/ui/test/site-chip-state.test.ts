import { describe, expect, it } from 'vitest';
import { originOf, siteChipState } from '../src/shell/site-chip-state';

describe('siteChipState', () => {
  it('shows a secure chip for an https page tab', () => {
    expect(siteChipState({ kind: 'page', url: 'https://example.com/a' })).toEqual({
      visible: true,
      insecure: false,
    });
  });

  it('marks an http page tab insecure', () => {
    expect(siteChipState({ kind: 'page', url: 'http://example.com/' })).toEqual({
      visible: true,
      insecure: true,
    });
  });

  it('hides the chip on internal tabs', () => {
    expect(siteChipState({ kind: 'internal', url: 'trove://library/' })).toEqual({
      visible: false,
      insecure: false,
    });
  });

  it('hides the chip for a non-web committed URL', () => {
    expect(siteChipState({ kind: 'page', url: 'about:blank' })).toEqual({
      visible: false,
      insecure: false,
    });
  });
});

describe('originOf', () => {
  it('returns the origin of a web URL', () => {
    expect(originOf('https://Example.com:8443/path')).toBe('https://example.com:8443');
  });

  it('rejects non-web and invalid URLs', () => {
    expect(originOf('trove://library/')).toBeNull();
    expect(originOf('not a url')).toBeNull();
    expect(originOf('')).toBeNull();
  });
});
