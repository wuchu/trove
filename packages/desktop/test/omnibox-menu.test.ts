import { describe, expect, it } from 'vitest';
import { normalizePasteAndGo } from '../src/browser/omnibox-menu';

describe('normalizePasteAndGo', () => {
  it('trims clipboard text before submitting', () => {
    expect(normalizePasteAndGo('  https://example.com/a \n')).toBe('https://example.com/a');
  });

  it('rejects empty or whitespace-only clipboard content', () => {
    expect(normalizePasteAndGo('')).toBeNull();
    expect(normalizePasteAndGo('   \n\t ')).toBeNull();
  });

  it('rejects non-string clipboard values', () => {
    expect(normalizePasteAndGo(null)).toBeNull();
    expect(normalizePasteAndGo(undefined)).toBeNull();
    expect(normalizePasteAndGo(42)).toBeNull();
  });
});
