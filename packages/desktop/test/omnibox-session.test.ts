import { describe, expect, it } from 'vitest';
import {
  isPageUserInput,
  OMNIBOX_INPUT_INTENT_MS,
  omniboxFocusAction,
} from '../src/browser/omnibox-session';

describe('isPageUserInput', () => {
  it('treats pointer presses and keystrokes as user intent', () => {
    expect(isPageUserInput({ type: 'mouseDown' })).toBe(true);
    expect(isPageUserInput({ type: 'keyDown' })).toBe(true);
  });

  it('ignores passive or programmatic events', () => {
    expect(isPageUserInput({ type: 'mouseMove' })).toBe(false);
    expect(isPageUserInput({ type: 'keyUp' })).toBe(false);
  });
});

describe('omniboxFocusAction', () => {
  it('ignores focus when no session is active', () => {
    expect(omniboxFocusAction({ sessionActive: false, lastPageInputAt: 0, now: 1000 })).toBe(
      'ignore'
    );
  });

  it('ends the session when focus follows recent page input', () => {
    expect(
      omniboxFocusAction({
        sessionActive: true,
        lastPageInputAt: 1000,
        now: 1000 + OMNIBOX_INPUT_INTENT_MS - 1,
      })
    ).toBe('end-session');
  });

  it('reclaims chrome focus when the page restores focus without input', () => {
    expect(omniboxFocusAction({ sessionActive: true, lastPageInputAt: 0, now: 5000 })).toBe(
      'reclaim-focus'
    );
  });

  it('treats stale input as page-driven focus', () => {
    expect(
      omniboxFocusAction({
        sessionActive: true,
        lastPageInputAt: 1000,
        now: 1000 + OMNIBOX_INPUT_INTENT_MS + 1,
      })
    ).toBe('reclaim-focus');
  });
});
