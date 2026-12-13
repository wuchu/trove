import { TITLEBAR_HEIGHT, TOOLBAR_HEIGHT, type ChatDock, type ViewLayout } from './layout';

type GlassRegionId = 'chrome' | 'titlebar' | 'chat' | 'chat-floating';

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
 * Extra glass below the content top. The content view paints above the pane,
 * so this tuck hides the pane's own specular bottom edge instead of letting it
 * draw a line between the address row and the page.
 */
const CHROME_GLASS_TUCK = 2;

/**
 * Regions are expressed in content-view coordinates (top-left origin), the same
 * space `computeLayout` uses, so the native side only has to flip them once.
 *
 * The title band and the address row tile as one `chrome` pane wherever they
 * share a width: Liquid Glass draws a specular edge on every pane, so abutting
 * a title-band pane with a toolbar pane would paint a line between the tab
 * strip and the address row. A docked chat column narrows the address row, so
 * the chrome splits into an L instead: one pane for the left chrome column and
 * one title-band strip above the chat column.
 */
export function computeGlassRegions(
  layout: ViewLayout,
  options: GlassRegionOptions = {}
): GlassRegion[] {
  const width = Math.max(0, Math.floor(layout.chrome.width));
  const height = Math.max(0, Math.floor(layout.chrome.height));
  if (width === 0 || height === 0) return [];

  const chatDock: ChatDock = options.chatDock ?? (layout.chatRect !== null ? 'docked' : 'off');
  const chatRect = chatDock === 'docked' ? layout.chatRect : null;
  const columnRight = chatRect ? Math.max(0, Math.min(width, Math.floor(chatRect.x))) : width;
  const chromeHeight = Math.max(0, Math.min(TOOLBAR_HEIGHT + CHROME_GLASS_TUCK, height));

  const regions: GlassRegion[] = [];
  if (columnRight > 0) {
    regions.push({
      id: 'chrome',
      x: 0,
      y: 0,
      width: columnRight,
      height: chromeHeight,
      cornerRadius: 0,
    });
  }

  if (chatRect) {
    const stripWidth = width - columnRight;
    if (stripWidth > 0) {
      regions.push({
        id: 'titlebar',
        x: columnRight,
        y: 0,
        width: stripWidth,
        height: Math.max(0, Math.min(TITLEBAR_HEIGHT, height)),
        cornerRadius: 0,
      });
    }
  }

  if (chatRect && chatRect.width > 0 && chatRect.height > 0) {
    regions.push({
      id: 'chat',
      x: chatRect.x,
      y: chatRect.y,
      width: chatRect.width,
      height: chatRect.height,
      cornerRadius: 0,
    });
  }

  return regions;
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
