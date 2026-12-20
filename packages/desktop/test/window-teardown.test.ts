import { describe, expect, it, vi } from 'vitest';
import type { BaseWindow, View } from 'electron';
import { isLiveWindow, isViewAttachedTo, runTeardownStep } from '../src/window/teardown';

/**
 * Fakes mirror the Electron destroyed-object contract: the JS wrapper stays
 * truthy after destruction and reading `contentView` throws.
 */
function makeView(destroyedContents = false): View {
  return {
    webContents: { isDestroyed: () => destroyedContents },
  } as unknown as View;
}

function makeWindow(opts: { destroyed?: boolean; children?: View[] } = {}): BaseWindow {
  const destroyed = opts.destroyed ?? false;
  const children = opts.children ?? [];
  return {
    isDestroyed: () => destroyed,
    get contentView() {
      if (destroyed) throw new TypeError('Object has been destroyed');
      return { children };
    },
  } as unknown as BaseWindow;
}

describe('isLiveWindow', () => {
  it('rejects null and destroyed windows whose wrappers are still truthy', () => {
    expect(isLiveWindow(null)).toBe(false);
    expect(isLiveWindow(undefined)).toBe(false);
    expect(isLiveWindow(makeWindow({ destroyed: true }))).toBe(false);
    expect(isLiveWindow(makeWindow())).toBe(true);
  });
});

describe('isViewAttachedTo', () => {
  it('reports attachment against the live contentView children', () => {
    const view = makeView();
    expect(isViewAttachedTo(makeWindow({ children: [view] }), view)).toBe(true);
    expect(isViewAttachedTo(makeWindow({ children: [] }), view)).toBe(false);
  });

  it('returns false for a view whose webContents is already destroyed', () => {
    const view = makeView(true);
    expect(isViewAttachedTo(makeWindow({ children: [view] }), view)).toBe(false);
  });

  it('does not throw when the window was destroyed (the Object-has-been-destroyed crash)', () => {
    const view = makeView();
    const win = makeWindow({ destroyed: true, children: [view] });
    expect(() => isViewAttachedTo(win, view)).not.toThrow();
    expect(isViewAttachedTo(win, view)).toBe(false);
    expect(isViewAttachedTo(null, view)).toBe(false);
  });
});

describe('runTeardownStep', () => {
  it('swallows a throwing step, reports it with the step name, and keeps later steps running', () => {
    const executed: string[] = [];
    const errors: Array<[string, string]> = [];
    const onError = (step: string, error: unknown) => errors.push([step, String(error)]);

    runTeardownStep(
      'hover-preview',
      () => {
        executed.push('hover-preview');
        throw new TypeError('Object has been destroyed');
      },
      onError
    );
    runTeardownStep('omnibox-release', () => executed.push('omnibox-release'), onError);
    runTeardownStep('tab-runtime-clear', () => executed.push('tab-runtime-clear'), onError);

    expect(executed).toEqual(['hover-preview', 'omnibox-release', 'tab-runtime-clear']);
    expect(errors).toHaveLength(1);
    expect(errors[0][0]).toBe('hover-preview');
    expect(errors[0][1]).toContain('Object has been destroyed');
  });

  it('does not invoke onError for a step that succeeds', () => {
    const onError = vi.fn();
    runTeardownStep('ok', () => {}, onError);
    expect(onError).not.toHaveBeenCalled();
  });
});
