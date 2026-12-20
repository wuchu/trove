import type { ChatDock } from './layout';

type GlassRegionId = 'chrome' | 'chat-floating';

export interface GlassRegion {
  id: GlassRegionId;
  x: number;
  y: number;
  width: number;
  height: number;
  cornerRadius: number;
}

interface GlassRegionOptions {
  chatDock?: ChatDock;
}

/** Radius of the full-window material behind the floating chat sidecar. */
export const FLOATING_CHAT_RADIUS = 16;

/**
 * The main window renders over one full-window glass pane. A single pane has no
 * internal material edges, so the title band, toolbar, Capture panel, and
 * docked chat all read as one continuous surface; page views cover it where
 * their content is opaque.
 */
export function computeGlassRegions(
  layout: { chrome: { width: number; height: number } },
  _options: GlassRegionOptions = {}
): GlassRegion[] {
  const width = Math.max(0, Math.floor(layout.chrome.width));
  const height = Math.max(0, Math.floor(layout.chrome.height));
  if (width === 0 || height === 0) return [];
  return [{ id: 'chrome', x: 0, y: 0, width, height, cornerRadius: 0 }];
}

export function computeFloatingGlassRegion(width: number, height: number): GlassRegion | null {
  if (width <= 0 || height <= 0) return null;
  return {
    id: 'chat-floating',
    x: 0,
    y: 0,
    width: Math.floor(width),
    height: Math.floor(height),
    cornerRadius: FLOATING_CHAT_RADIUS,
  };
}
