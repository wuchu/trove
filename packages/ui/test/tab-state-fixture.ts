import type { BrowserTabState } from '../src/bridge/types';

/**
 * Defaults describe a loaded, secure, silent page. Tests override only the
 * identity field under assertion so a new tab-state field never turns into a
 * repository-wide fixture edit.
 */
export function makeTab(overrides: Partial<BrowserTabState> = {}): BrowserTabState {
  const id = overrides.id ?? 'tab-1';
  return {
    id,
    kind: 'page',
    route: null,
    title: 'Example',
    url: 'https://example.com/',
    loading: false,
    canGoBack: false,
    canGoForward: false,
    error: null,
    active: false,
    closable: true,
    owner: 'user',
    capturing: false,
    faviconUrl: null,
    audible: false,
    muted: false,
    secure: true,
    pendingUrl: null,
    ...overrides,
  };
}
