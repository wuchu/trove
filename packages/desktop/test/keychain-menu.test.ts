import { describe, expect, it } from 'vitest';
import { keychainFillEligible, mergeAccountCandidates } from '../src/credentials/menu';

const valid = {
  enabled: true,
  tabKind: 'page' as const,
  owner: 'user' as const,
  url: 'https://example.com/login',
  formControlType: 'input-password',
};

describe('keychainFillEligible', () => {
  it('accepts an enabled HTTPS user page password field', () => {
    expect(keychainFillEligible(valid)).toBe(true);
  });

  it('rejects when the preference is off', () => {
    expect(keychainFillEligible({ ...valid, enabled: false })).toBe(false);
  });

  it('rejects internal and agent tabs', () => {
    expect(keychainFillEligible({ ...valid, tabKind: 'internal' })).toBe(false);
    expect(keychainFillEligible({ ...valid, owner: 'agent' })).toBe(false);
  });

  it('rejects non-password controls', () => {
    expect(keychainFillEligible({ ...valid, formControlType: 'input-text' })).toBe(false);
  });

  it('rejects insecure pages', () => {
    expect(keychainFillEligible({ ...valid, url: 'http://example.com/login' })).toBe(false);
  });
});

describe('mergeAccountCandidates', () => {
  it('keeps the page username first and dedupes the index', () => {
    expect(mergeAccountCandidates('alice', ['bob', 'alice', 'carol'])).toEqual([
      'alice',
      'bob',
      'carol',
    ]);
  });

  it('ignores empty and whitespace entries', () => {
    expect(mergeAccountCandidates('  ', ['', ' bob '])).toEqual(['bob']);
  });

  it('caps the menu list', () => {
    const indexed = Array.from({ length: 20 }, (_, i) => `user${i}`);
    expect(mergeAccountCandidates(null, indexed)).toHaveLength(10);
  });
});
