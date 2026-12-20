import type { NavigationState } from '../ipc/contract';

const COMPARED_KEYS = [
  'url',
  'title',
  'loading',
  'loadProgress',
  'canGoBack',
  'canGoForward',
  'error',
  'view',
] as const;

export function mergeNavigationState(
  current: NavigationState,
  patch: Partial<NavigationState>
): NavigationState {
  return { ...current, ...patch };
}

/**
 * Load events publish many identical snapshots; comparing the user-visible
 * fields keeps the chrome from re-rendering the address bar and tab strip for
 * nothing.
 */
export function navigationStateChanged(previous: NavigationState, next: NavigationState): boolean {
  return COMPARED_KEYS.some((key) => previous[key] !== next[key]);
}
