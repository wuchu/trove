import { describe, expect, it } from 'vitest';
import type { ViewLayout } from '../src/window/layout';
import {
  computeFloatingGlassRegion,
  computeGlassRegions,
  FLOATING_CHAT_RADIUS,
  type GlassRegion,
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
    ...overrides,
  };
}

function overlaps(a: GlassRegion, b: GlassRegion): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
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
  it('tiles the chrome without overlap with a docked chat', () => {
    const regions = computeGlassRegions(layout(), { chatDock: 'docked' });
    expect(regions.map((region) => region.id)).toEqual(['chrome', 'titlebar', 'chat']);
    for (let i = 0; i < regions.length; i += 1) {
      for (let j = i + 1; j < regions.length; j += 1) {
        expect(overlaps(regions[i], regions[j]), `${regions[i].id} × ${regions[j].id}`).toBe(false);
      }
    }
  });

  it('merges the title band and address row into one pane when the chat is off', () => {
    const regions = computeGlassRegions(layout(), { chatDock: 'off' });
    expect(regions.map((region) => region.id)).toEqual(['chrome']);
    expect(regions[0]).toMatchObject({ x: 0, y: 0, width: 1200, height: 98 });
  });

  it('keeps one chrome pane while the chat floats', () => {
    const regions = computeGlassRegions(layout(), { chatDock: 'floating' });
    expect(regions.map((region) => region.id)).toEqual(['chrome']);
    expect(regions[0]).toMatchObject({ x: 0, y: 0, width: 1200, height: 98 });
  });

  it('splits the chrome into an L around a docked chat column', () => {
    const [chrome, titlebar] = computeGlassRegions(layout(), { chatDock: 'docked' });
    expect(chrome).toMatchObject({ x: 0, y: 0, width: 800, height: 98 });
    expect(titlebar).toMatchObject({ x: 800, y: 0, width: 400, height: 44 });
  });

  it('never draws a horizontal pane edge across the address row', () => {
    for (const chatDock of ['off', 'floating', 'docked'] as const) {
      const regions = computeGlassRegions(layout(), { chatDock });
      const chrome = regions.find((region) => region.id === 'chrome');
      expect(chrome).toMatchObject({ y: 0, height: 98 });
      for (const region of regions) {
        if (region.id === 'chat' || region === chrome) continue;
        expect(region.x).toBeGreaterThanOrEqual(chrome!.width);
      }
    }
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
