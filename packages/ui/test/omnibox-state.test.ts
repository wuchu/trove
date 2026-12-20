import { describe, expect, it } from 'vitest';
import {
  shouldApplyInlineCompletion,
  shouldEndSessionOnChromePointer,
  shouldSyncAddressFromNavigation,
} from '../src/shell/omnibox-state';

describe('shouldSyncAddressFromNavigation', () => {
  it('suppresses navigation writes while the address session is active', () => {
    expect(shouldSyncAddressFromNavigation(true)).toBe(false);
  });

  it('syncs the committed URL after the session ends', () => {
    expect(shouldSyncAddressFromNavigation(false)).toBe(true);
  });
});

describe('shouldEndSessionOnChromePointer', () => {
  it('ends the session when a chrome click lands outside the address input', () => {
    expect(
      shouldEndSessionOnChromePointer({ sessionActive: true, targetIsAddressInput: false })
    ).toBe(true);
  });

  it('keeps the session for clicks inside the address input', () => {
    expect(
      shouldEndSessionOnChromePointer({ sessionActive: true, targetIsAddressInput: true })
    ).toBe(false);
  });

  it('does nothing when no session is active', () => {
    expect(
      shouldEndSessionOnChromePointer({ sessionActive: false, targetIsAddressInput: false })
    ).toBe(false);
  });
});

describe('shouldApplyInlineCompletion', () => {
  const base = {
    inline: 'mple.com',
    value: 'exa',
    base: 'exa',
    selectionStart: 3,
    suppressed: false,
  };

  it('applies only when the field is unchanged and the caret is at the end', () => {
    expect(shouldApplyInlineCompletion(base)).toBe(true);
    expect(shouldApplyInlineCompletion({ ...base, inline: null })).toBe(false);
    expect(shouldApplyInlineCompletion({ ...base, value: 'exa!' })).toBe(false);
    expect(shouldApplyInlineCompletion({ ...base, selectionStart: 1 })).toBe(false);
    expect(shouldApplyInlineCompletion({ ...base, suppressed: true })).toBe(false);
  });

  it('stays disabled after backspace until the next typed character', () => {
    expect(shouldApplyInlineCompletion({ ...base, suppressed: true })).toBe(false);
    expect(shouldApplyInlineCompletion({ ...base, suppressed: false })).toBe(true);
  });
});
