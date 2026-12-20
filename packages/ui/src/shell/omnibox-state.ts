/**
 * The address-editing session is owned by the chrome. Navigation snapshots may
 * only rewrite the field once the session has ended, even if the page briefly
 * takes focus or starts loading mid-edit.
 */
export function shouldSyncAddressFromNavigation(sessionActive: boolean): boolean {
  return !sessionActive;
}

/**
 * A chrome pointer-down outside the address input is user intent to leave the
 * omnibox; clicks on the omnibox overlay itself are handled by its own view.
 */
export function shouldEndSessionOnChromePointer(input: {
  sessionActive: boolean;
  targetIsAddressInput: boolean;
}): boolean {
  return input.sessionActive && !input.targetIsAddressInput;
}

interface InlineCompletionState {
  inline: string | null;
  value: string;
  base: string;
  selectionStart: number | null;
  suppressed: boolean;
}

/**
 * Inline completion is only safe when the field still contains exactly the
 * typed prefix, the caret is at the end, and the user has not just deleted.
 */
export function shouldApplyInlineCompletion(state: InlineCompletionState): boolean {
  return (
    !state.suppressed &&
    Boolean(state.inline) &&
    state.value === state.base &&
    state.selectionStart === state.value.length
  );
}
