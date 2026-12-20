import { describe, expect, it } from 'vitest';
import { mergeNavigationState, navigationStateChanged } from '../src/browser/navigation-state';
import type { NavigationState } from '../src/ipc/contract';

const base: NavigationState = {
  url: 'https://example.com/',
  title: 'Example',
  loading: false,
  loadProgress: 0,
  canGoBack: false,
  canGoForward: false,
  error: null,
  view: 'page',
};

describe('mergeNavigationState', () => {
  it('applies patches without mutating the current snapshot', () => {
    const next = mergeNavigationState(base, { loading: true, error: 'boom' });
    expect(next).toEqual({ ...base, loading: true, error: 'boom' });
    expect(base.loading).toBe(false);
    expect(base.error).toBeNull();
  });
});

describe('navigationStateChanged', () => {
  it('reports identical snapshots as unchanged', () => {
    expect(navigationStateChanged(base, mergeNavigationState(base, {}))).toBe(false);
  });

  it('detects user-visible field changes', () => {
    expect(
      navigationStateChanged(base, mergeNavigationState(base, { url: 'https://b.example/' }))
    ).toBe(true);
    expect(navigationStateChanged(base, mergeNavigationState(base, { title: 'New' }))).toBe(true);
    expect(navigationStateChanged(base, mergeNavigationState(base, { loading: true }))).toBe(true);
    expect(navigationStateChanged(base, mergeNavigationState(base, { loadProgress: 0.55 }))).toBe(
      true
    );
    expect(navigationStateChanged(base, mergeNavigationState(base, { canGoBack: true }))).toBe(
      true
    );
    expect(navigationStateChanged(base, mergeNavigationState(base, { canGoForward: true }))).toBe(
      true
    );
    expect(navigationStateChanged(base, mergeNavigationState(base, { error: 'x' }))).toBe(true);
  });

  it('ignores a repeated progress value', () => {
    const loading = mergeNavigationState(base, { loading: true, loadProgress: 0.55 });
    expect(
      navigationStateChanged(loading, mergeNavigationState(loading, { loadProgress: 0.55 }))
    ).toBe(false);
  });
});
