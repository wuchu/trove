import { describe, expect, it } from 'vitest';
import type { ViewLayout } from '../src/window/layout';
import {
  computeFloatingGlassRegion,
  computeGlassRegions,
  FLOATING_CHAT_RADIUS,
} from '../src/window/glass-regions';
import { resolveGlassState, resolveGlassStyle } from '../src/window/glass-state';

const baseInput = {
  platform: 'darwin' as NodeJS.Platform,
  disabled: false,
  reduceTransparency: false,
  fullscreen: false,
  liquidSupported: true,
  liquidStyle: 'clear' as const,
};

function layout(overrides: Partial<ViewLayout> = {}): ViewLayout {
  return {
    chrome: { x: 0, y: 0, width: 1200, height: 800 },
    content: { x: 0, y: 96, width: 800, height: 704 },
    backdrop: { x: 0, y: 96, width: 800, height: 704 },
    contentTop: 96,
    chatRect: { x: 800, y: 44, width: 400, height: 756 },
    captureRect: null,
    ...overrides,
  };
}

describe('resolveGlassStyle', () => {
  it('defaults to clear', () => {
    expect(resolveGlassStyle({})).toBe('clear');
  });

  it('opts into regular only when explicitly requested', () => {
    expect(resolveGlassStyle({ BMR_GLASS_STYLE: 'regular' })).toBe('regular');
    expect(resolveGlassStyle({ BMR_GLASS_STYLE: 'REGULAR' })).toBe('regular');
    expect(resolveGlassStyle({ BMR_GLASS_STYLE: 'clear' })).toBe('clear');
    expect(resolveGlassStyle({ BMR_GLASS_STYLE: 'anything' })).toBe('clear');
  });
});

describe('resolveGlassState', () => {
  it('activates the liquid backend on macOS 26', () => {
    expect(resolveGlassState(baseInput)).toEqual({
      active: true,
      backend: 'liquid',
      materialStyle: 'clear',
      reason: 'liquid',
      fullscreen: false,
    });
  });

  it('reports the regular material style when opted in', () => {
    expect(resolveGlassState({ ...baseInput, liquidStyle: 'regular' })).toMatchObject({
      active: true,
      backend: 'liquid',
      materialStyle: 'regular',
    });
  });

  it('falls back to vibrancy when NSGlassEffectView is unavailable', () => {
    expect(resolveGlassState({ ...baseInput, liquidSupported: false })).toMatchObject({
      active: true,
      backend: 'vibrancy',
      materialStyle: 'classic',
    });
  });

  it('stays opaque outside macOS', () => {
    expect(resolveGlassState({ ...baseInput, platform: 'win32' })).toMatchObject({
      active: false,
      backend: 'opaque',
      materialStyle: 'none',
      reason: 'macOS only',
    });
  });

  it('honors the env kill switch', () => {
    expect(resolveGlassState({ ...baseInput, disabled: true })).toMatchObject({
      active: false,
      backend: 'opaque',
      materialStyle: 'none',
      reason: 'BMR_DISABLE_GLASS',
    });
  });

  it('honors Reduce Transparency', () => {
    expect(resolveGlassState({ ...baseInput, reduceTransparency: true })).toMatchObject({
      active: false,
      backend: 'opaque',
      materialStyle: 'none',
      reason: 'reduce-transparency',
    });
  });

  it('turns the material off in fullscreen but reports the backend', () => {
    expect(resolveGlassState({ ...baseInput, fullscreen: true })).toEqual({
      active: false,
      backend: 'liquid',
      materialStyle: 'none',
      reason: 'fullscreen',
      fullscreen: true,
    });
  });
});

describe('computeGlassRegions', () => {
  it('covers the whole window with one pane', () => {
    expect(computeGlassRegions(layout(), { chatDock: 'docked' })).toEqual([
      { id: 'chrome', x: 0, y: 0, width: 1200, height: 800, cornerRadius: 0 },
    ]);
  });

  it('stays a single pane with chat and capture columns open', () => {
    const regions = computeGlassRegions(
      layout({ captureRect: { x: 400, y: 96, width: 400, height: 704 } }),
      { chatDock: 'docked' }
    );
    expect(regions).toHaveLength(1);
    expect(regions[0]).toMatchObject({ x: 0, y: 0, width: 1200, height: 800 });
  });

  it('returns no regions for an empty window', () => {
    expect(computeGlassRegions({ chrome: { width: 0, height: 0 } })).toEqual([]);
  });
});

describe('computeFloatingGlassRegion', () => {
  it('covers the floating chat with rounded corners', () => {
    expect(computeFloatingGlassRegion(400, 756)).toEqual({
      id: 'chat-floating',
      x: 0,
      y: 0,
      width: 400,
      height: 756,
      cornerRadius: FLOATING_CHAT_RADIUS,
    });
  });

  it('returns null for empty sizes', () => {
    expect(computeFloatingGlassRegion(0, 400)).toBeNull();
  });
});
