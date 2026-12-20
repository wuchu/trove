export interface LoadBarState {
  phase: 'hidden' | 'loading' | 'completing' | 'fading';
  /** Fill extent 0–1: the estimate while loading, held while completing, 1 while fading. */
  value: number;
  /** Active tab the bar belongs to; a different tab never inherits the bar. */
  tabId: string | null;
}

export type LoadBarEvent =
  | { type: 'sync'; loading: boolean; progress: number; tabId: string | null }
  | { type: 'settle' }
  | { type: 'hide' };

export const initialLoadBarState: LoadBarState = { phase: 'hidden', value: 0, tabId: null };

export function clampLoadProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Electron reports several loading epochs per site visit (redirect hops,
 * script re-navigations, renderer swaps). A stop therefore parks the bar in
 * `completing` at its last extent; a load that starts before the grace timer
 * fires resumes from that extent instead of restarting, and only a quiet window
 * lets it fill and fade. A load that starts after the fade began, or on another
 * tab, is a new cycle that restarts from its first checkpoint.
 */
export function reduceLoadBar(state: LoadBarState, event: LoadBarEvent): LoadBarState {
  if (event.type === 'settle') {
    return state.phase === 'completing' ? { ...state, phase: 'fading', value: 1 } : state;
  }
  if (event.type === 'hide') {
    return state.phase === 'fading' ? { ...state, phase: 'hidden', value: 0 } : state;
  }

  const { loading, tabId } = event;
  if (!loading) {
    if (state.tabId !== tabId) {
      return state.phase === 'hidden' ? state : { phase: 'hidden', value: 0, tabId };
    }
    return state.phase === 'loading' ? { ...state, phase: 'completing' } : state;
  }

  const value = clampLoadProgress(event.progress);
  const resumed = state.phase === 'completing' && state.tabId === tabId;
  const nextValue = resumed ? Math.max(state.value, value) : value;
  if (state.phase === 'loading' && state.tabId === tabId && state.value === nextValue) {
    return state;
  }
  return { phase: 'loading', value: nextValue, tabId };
}
