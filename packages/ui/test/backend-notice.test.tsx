// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BACKEND_MAX_RESTARTS,
  BackendNotice,
  shouldShowBackendNotice,
} from '../src/shell/BackendNotice';
import type { BackendState } from '../src/bridge/types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function state(patch: Partial<BackendState>): BackendState {
  return {
    status: 'running',
    wsUrl: 'ws://localhost:8765',
    httpBaseUrl: 'http://localhost:8766',
    restarts: 0,
    ...patch,
  };
}

beforeEach(() => {
  window.matchMedia =
    window.matchMedia ||
    ((query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList);
});

afterEach(() => {
  const current = root;
  if (current) {
    act(() => current.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  document.body.innerHTML = '';
});

function renderNotice(backend: BackendState, onRestart = () => undefined) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(<BackendNotice state={backend} onRestart={onRestart} />);
  });
}

describe('shouldShowBackendNotice', () => {
  it('is visible for restarting and unavailable only', () => {
    expect(shouldShowBackendNotice(state({ status: 'restarting', restarts: 1 }))).toBe(true);
    expect(shouldShowBackendNotice(state({ status: 'unavailable' }))).toBe(true);
    expect(shouldShowBackendNotice(state({ status: 'running' }))).toBe(false);
    expect(shouldShowBackendNotice(state({ status: 'starting' }))).toBe(false);
    expect(shouldShowBackendNotice(state({ status: 'stopped' }))).toBe(false);
    expect(shouldShowBackendNotice(null)).toBe(false);
  });
});

describe('BackendNotice', () => {
  it('shows the restart count and the manual restart action', () => {
    const onRestart = vi.fn();
    renderNotice(
      state({ status: 'restarting', restarts: 1, error: 'backend exited (1)' }),
      onRestart
    );

    const text = container!.textContent ?? '';
    expect(text).toContain(`1/${BACKEND_MAX_RESTARTS}`);
    expect(text).toContain('backend exited (1)');

    const button = container!.querySelector('.ant-alert-actions button');
    expect(button).toBeDefined();
    act(() => {
      button!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it('switches to the unavailable copy after the restart budget is spent', () => {
    renderNotice(
      state({ status: 'unavailable', restarts: BACKEND_MAX_RESTARTS, error: 'restart limit' })
    );
    const text = container!.textContent ?? '';
    expect(text).toContain(`${BACKEND_MAX_RESTARTS}/${BACKEND_MAX_RESTARTS}`);
    expect(text).toContain('restart limit');
  });
});
