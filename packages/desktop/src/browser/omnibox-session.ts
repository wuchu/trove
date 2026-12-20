export type OmniboxFocusAction = 'ignore' | 'end-session' | 'reclaim-focus';

/** How recently a real page input marks a content focus as user intent. */
export const OMNIBOX_INPUT_INTENT_MS = 500;

export function isPageUserInput(input: { type: string }): boolean {
  return input.type === 'mouseDown' || input.type === 'keyDown';
}

/**
 * Decides what a content-view focus event means for an active address session.
 * Page scripts can restore focus during a load; only focus that follows real
 * page input (a click or a keystroke) counts as the user leaving the omnibox.
 */
export function omniboxFocusAction(input: {
  sessionActive: boolean;
  lastPageInputAt: number;
  now: number;
}): OmniboxFocusAction {
  if (!input.sessionActive) return 'ignore';
  if (input.lastPageInputAt > 0 && input.now - input.lastPageInputAt < OMNIBOX_INPUT_INTENT_MS) {
    return 'end-session';
  }
  return 'reclaim-focus';
}
