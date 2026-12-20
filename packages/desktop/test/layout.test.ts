import { describe, expect, it } from 'vitest';
import {
  CAPTURE_CONTENT_MIN_WIDTH,
  CAPTURE_MAX_WIDTH,
  CAPTURE_MIN_WIDTH,
  CAPTURE_WIDTH,
  CHAT_DOCK_WIDTH,
  TITLEBAR_HEIGHT,
  TOOLBAR_HEIGHT,
  TRAFFIC_LIGHT_RESERVE_WIDTH,
  computeCapturePanel,
  computeLayout,
  computeOmniboxOverlayRect,
  computePermissionBubbleRect,
  computeToolsMenuRect,
  toolsMenuContentHeight,
  normalizeCapturePanelWidth,
  resolveChatDock,
  OMNIBOX_MAX_ROWS,
  OMNIBOX_PANEL_PADDING,
  OMNIBOX_ROW_HEIGHT,
  PERMISSION_BUBBLE_GAP,
  PERMISSION_BUBBLE_MAX_WIDTH,
  PERMISSION_BUBBLE_MIN_WIDTH,
} from '../src/window/layout';

describe('computeLayout', () => {
  it('keeps the chrome budget at the title band plus address row', () => {
    expect(TITLEBAR_HEIGHT).toBe(44);
    expect(TOOLBAR_HEIGHT).toBe(TITLEBAR_HEIGHT + 52);
    expect(TRAFFIC_LIGHT_RESERVE_WIDTH).toBeGreaterThanOrEqual(80);
  });

  it('extends the workspace flush to both window edges', () => {
    const result = computeLayout({ width: 1280, height: 860 });

    expect(result.chrome).toEqual({ x: 0, y: 0, width: 1280, height: 860 });
    expect(result.contentTop).toBe(TOOLBAR_HEIGHT);
    expect(result.chatRect).toBeNull();
    expect(result.content).toEqual({
      x: 0,
      y: TOOLBAR_HEIGHT,
      width: 1280,
      height: 860 - TOOLBAR_HEIGHT,
    });
    expect(result.backdrop).toEqual(result.content);
  });

  it('does not reserve width for a floating chat sidecar', () => {
    const result = computeLayout({ width: 1280, height: 860 }, { chatDock: 'floating' });
    expect(result.chatRect).toBeNull();
    expect(result.content.width).toBe(1280);
  });

  it('docks the chat flush from the title band to the bottom', () => {
    const result = computeLayout({ width: 1280, height: 860 }, { chatDock: 'docked' });

    expect(result.chatRect).toEqual({
      x: 1280 - CHAT_DOCK_WIDTH,
      y: TITLEBAR_HEIGHT,
      width: CHAT_DOCK_WIDTH,
      height: 860 - TITLEBAR_HEIGHT,
    });
    expect(result.content.width).toBe(1280 - CHAT_DOCK_WIDTH);
  });

  it('narrows the content by the capture dock width when open', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { chatDock: 'docked', captureOpen: true }
    );

    expect(result.content.width).toBe(1280 - CHAT_DOCK_WIDTH - CAPTURE_WIDTH);
    expect(result.content.height).toBe(860 - TOOLBAR_HEIGHT);
    expect(result.backdrop.width).toBe(1280 - CHAT_DOCK_WIDTH - CAPTURE_WIDTH);
    expect(result.captureRect).toEqual({
      x: 1280 - CHAT_DOCK_WIDTH - CAPTURE_WIDTH,
      y: TOOLBAR_HEIGHT,
      width: CAPTURE_WIDTH,
      height: 860 - TOOLBAR_HEIGHT,
    });
  });

  it('honors a persisted preferred capture width', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { chatDock: 'off', captureOpen: true, captureWidth: 420 }
    );

    expect(result.captureRect?.width).toBe(420);
    expect(result.content.width).toBe(1280 - 420);
    expect(result.backdrop.width).toBe(1280 - 420);
  });

  it('clamps the capture width to the minimum', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { chatDock: 'off', captureOpen: true, captureWidth: 120 }
    );

    expect(result.captureRect?.width).toBe(CAPTURE_MIN_WIDTH);
  });

  it('clamps the capture width to the maximum', () => {
    const result = computeLayout(
      { width: 1600, height: 860 },
      { chatDock: 'off', captureOpen: true, captureWidth: 1200 }
    );

    expect(result.captureRect?.width).toBe(CAPTURE_MAX_WIDTH);
  });

  it('keeps the page content floor while leaving room for both', () => {
    const result = computeLayout(
      { width: 900, height: 860 },
      { chatDock: 'docked', captureOpen: true, captureWidth: 420 }
    );

    // 900 - 400 chat leaves 500; the panel takes its 280 minimum so the page keeps 220.
    expect(result.captureRect?.width).toBe(CAPTURE_MIN_WIDTH);
    expect(result.content.width).toBe(900 - CHAT_DOCK_WIDTH - CAPTURE_MIN_WIDTH);
  });

  it('stops growing the capture panel before the page loses its floor', () => {
    const result = computeLayout(
      { width: 1100, height: 860 },
      { chatDock: 'off', captureOpen: true, captureWidth: 700 }
    );

    expect(result.captureRect?.width).toBe(1100 - CAPTURE_CONTENT_MIN_WIDTH);
    expect(result.content.width).toBe(CAPTURE_CONTENT_MIN_WIDTH);
  });

  it('sheds the page before shrinking the panel below its minimum', () => {
    const result = computeLayout(
      { width: 620, height: 860 },
      { chatDock: 'docked', captureOpen: true }
    );

    // 620 - 400 chat leaves 220, below the 280 floor: the panel takes the remainder.
    expect(result.captureRect?.width).toBe(220);
    expect(result.content.width).toBe(0);
  });

  it('ignores the capture panel on internal page tabs', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { chatDock: 'docked', captureOpen: true, internalTab: true }
    );

    expect(result.content.width).toBe(1280 - CHAT_DOCK_WIDTH);
  });

  it('clamps content and backdrop dimensions at zero for tiny windows', () => {
    const result = computeLayout({ width: 100, height: 40 });

    expect(result.content).toEqual({ x: 0, y: TOOLBAR_HEIGHT, width: 100, height: 0 });
    expect(result.backdrop).toEqual({ x: 0, y: TOOLBAR_HEIGHT, width: 100, height: 0 });
  });

  it('clamps the dock width to the window width', () => {
    const result = computeLayout({ width: 300, height: 500 }, { chatDock: 'docked' });
    expect(result.chatRect?.width).toBe(300);
    expect(result.chatRect?.x).toBe(0);
    expect(result.content.width).toBe(0);
  });

  it('floors fractional window sizes', () => {
    const result = computeLayout({ width: 1280.9, height: 860.9 });

    expect(result.chrome.width).toBe(1280);
    expect(result.chrome.height).toBe(860);
  });
});

describe('computeCapturePanel', () => {
  it('returns null when the capture panel is closed', () => {
    expect(computeCapturePanel({ width: 1280, height: 860 }, { chatDock: 'docked' })).toBeNull();
  });

  it('returns null on internal page tabs', () => {
    expect(
      computeCapturePanel({ width: 1280, height: 860 }, { internalTab: true, captureOpen: true })
    ).toBeNull();
  });

  it('docks flush to the right of the page, left of the chat column', () => {
    const result = computeCapturePanel(
      { width: 1280, height: 860 },
      { chatDock: 'docked', captureOpen: true }
    );

    expect(result).toEqual({
      x: 1280 - CHAT_DOCK_WIDTH - CAPTURE_WIDTH,
      y: TOOLBAR_HEIGHT,
      width: CAPTURE_WIDTH,
      height: 860 - TOOLBAR_HEIGHT,
    });
    expect(result!.x + result!.width).toBe(1280 - CHAT_DOCK_WIDTH);
  });

  it('matches the shrunken page width', () => {
    const size = { width: 1280, height: 860 };
    const layout = computeLayout(size, { chatDock: 'docked', captureOpen: true });
    const panel = computeCapturePanel(size, { chatDock: 'docked', captureOpen: true });
    const chatLeft = size.width - CHAT_DOCK_WIDTH;

    expect(panel).not.toBeNull();
    expect(panel!.x).toBe(layout.content.width);
    expect(panel!.x + panel!.width).toBe(chatLeft);
  });

  it('extends to the window edge when the chat is floating', () => {
    const result = computeCapturePanel(
      { width: 1280, height: 860 },
      { chatDock: 'floating', captureOpen: true }
    );

    expect(result).toEqual({
      x: 1280 - CAPTURE_WIDTH,
      y: TOOLBAR_HEIGHT,
      width: CAPTURE_WIDTH,
      height: 860 - TOOLBAR_HEIGHT,
    });
  });

  it('clamps the panel width to the available content area', () => {
    const result = computeCapturePanel(
      { width: 100, height: 40 },
      { chatDock: 'off', captureOpen: true }
    );

    expect(result).toEqual({ x: 0, y: TOOLBAR_HEIGHT, width: 100, height: 0 });
  });

  it('floors fractional window sizes', () => {
    const result = computeCapturePanel(
      { width: 1280.9, height: 860.9 },
      { chatDock: 'off', captureOpen: true }
    );

    expect(result).toEqual({
      x: 1280 - CAPTURE_WIDTH,
      y: TOOLBAR_HEIGHT,
      width: CAPTURE_WIDTH,
      height: 860 - TOOLBAR_HEIGHT,
    });
  });

  it('matches the layout capture rectangle', () => {
    const size = { width: 1280, height: 860 };
    const options = { chatDock: 'docked' as const, captureOpen: true, captureWidth: 360 };

    expect(computeCapturePanel(size, options)).toEqual(computeLayout(size, options).captureRect);
  });

  it('uses the persisted preferred width', () => {
    const result = computeCapturePanel(
      { width: 1280, height: 860 },
      { chatDock: 'off', captureOpen: true, captureWidth: 400 }
    );

    expect(result?.width).toBe(400);
  });
});

describe('normalizeCapturePanelWidth', () => {
  it('defaults invalid values to the standard width', () => {
    expect(normalizeCapturePanelWidth(undefined)).toBe(CAPTURE_WIDTH);
    expect(normalizeCapturePanelWidth('wide')).toBe(CAPTURE_WIDTH);
    expect(normalizeCapturePanelWidth(Number.NaN)).toBe(CAPTURE_WIDTH);
  });

  it('clamps and rounds to the preferred-width bounds', () => {
    expect(normalizeCapturePanelWidth(120)).toBe(CAPTURE_MIN_WIDTH);
    expect(normalizeCapturePanelWidth(400.6)).toBe(401);
    expect(normalizeCapturePanelWidth(5000)).toBe(CAPTURE_MAX_WIDTH);
  });
});

describe('resolveChatDock', () => {
  it('floats only with the native addon and at least 380px of room', () => {
    expect(resolveChatDock({ nativeAvailable: true, fullscreen: false, spaceRight: 380 })).toBe(
      'floating'
    );
    expect(resolveChatDock({ nativeAvailable: true, fullscreen: false, spaceRight: 379 })).toBe(
      'docked'
    );
    expect(resolveChatDock({ nativeAvailable: true, fullscreen: false, spaceRight: 0 })).toBe(
      'docked'
    );
  });

  it('docks without the native addon or while fullscreen', () => {
    expect(resolveChatDock({ nativeAvailable: false, fullscreen: false, spaceRight: 900 })).toBe(
      'docked'
    );
    expect(resolveChatDock({ nativeAvailable: true, fullscreen: true, spaceRight: 900 })).toBe(
      'docked'
    );
  });
});

describe('computeOmniboxOverlayRect', () => {
  it('positions the overlay directly below the address field', () => {
    const rect = computeOmniboxOverlayRect({ x: 120, y: 60, width: 480, height: 32 }, 4, {
      width: 1280,
      height: 860,
    });

    expect(rect).toEqual({
      x: 120,
      y: 92,
      width: 480,
      height: 4 * OMNIBOX_ROW_HEIGHT + OMNIBOX_PANEL_PADDING,
    });
  });

  it('caps the overlay at the maximum number of rows', () => {
    const rect = computeOmniboxOverlayRect({ x: 120, y: 60, width: 480, height: 32 }, 20, {
      width: 1280,
      height: 860,
    });
    expect(rect.height).toBe(OMNIBOX_MAX_ROWS * OMNIBOX_ROW_HEIGHT + OMNIBOX_PANEL_PADDING);
  });

  it('clamps the rectangle inside the window', () => {
    const rect = computeOmniboxOverlayRect({ x: 1100, y: 700, width: 400, height: 32 }, 8, {
      width: 1280,
      height: 760,
    });
    expect(rect.x).toBe(1100);
    expect(rect.y).toBe(732);
    expect(rect.width).toBe(180);
    expect(rect.height).toBe(28);
  });

  it('returns a zero-height rectangle without rows', () => {
    const rect = computeOmniboxOverlayRect({ x: 120, y: 60, width: 480, height: 32 }, 0, {
      width: 1280,
      height: 860,
    });
    expect(rect.height).toBe(OMNIBOX_PANEL_PADDING);
  });
});

describe('computePermissionBubbleRect', () => {
  it('anchors below the address field with a small gap', () => {
    const rect = computePermissionBubbleRect({ x: 120, y: 44, width: 380, height: 36 }, 148, {
      width: 1280,
      height: 860,
    });
    expect(rect).toEqual({ x: 120, y: 44 + 36 + PERMISSION_BUBBLE_GAP, width: 380, height: 148 });
  });

  it('keeps the width between the fixed bounds', () => {
    const narrow = computePermissionBubbleRect({ x: 100, y: 44, width: 200, height: 36 }, 140, {
      width: 1280,
      height: 860,
    });
    const wide = computePermissionBubbleRect({ x: 100, y: 44, width: 900, height: 36 }, 140, {
      width: 1280,
      height: 860,
    });
    expect(narrow.width).toBe(PERMISSION_BUBBLE_MIN_WIDTH);
    expect(wide.width).toBe(PERMISSION_BUBBLE_MAX_WIDTH);
  });

  it('clamps the bubble inside the right edge', () => {
    const rect = computePermissionBubbleRect({ x: 1200, y: 44, width: 380, height: 36 }, 140, {
      width: 1280,
      height: 860,
    });
    expect(rect.x).toBe(1280 - 380);
    expect(rect.x + rect.width).toBeLessThanOrEqual(1280);
  });

  it('clamps the measured height to the remaining window', () => {
    const rect = computePermissionBubbleRect({ x: 120, y: 800, width: 380, height: 36 }, 200, {
      width: 1280,
      height: 860,
    });
    expect(rect.height).toBe(20);
  });
});

describe('computeToolsMenuRect', () => {
  const items = [
    { key: 'find' },
    { key: 'zoom-out', dividerBefore: true },
    { key: 'rotate', dividerBefore: true },
  ];

  it('hangs from the button right edge below it', () => {
    const rect = computeToolsMenuRect({ x: 1823, y: 54, width: 32, height: 32 }, items, {
      width: 1920,
      height: 1080,
    });
    expect(rect.x).toBe(1823 + 32 - 240);
    expect(rect.y).toBe(54 + 32 + 4);
    expect(rect.width).toBe(240);
    expect(rect.height).toBe(toolsMenuContentHeight(items));
  });

  it('clamps to the left window edge', () => {
    const rect = computeToolsMenuRect({ x: 10, y: 54, width: 32, height: 32 }, items, {
      width: 300,
      height: 1080,
    });
    expect(rect.x).toBe(0);
    expect(rect.width).toBe(240);
  });

  it('clamps height when the menu would run past the bottom', () => {
    const rect = computeToolsMenuRect({ x: 100, y: 1060, width: 32, height: 32 }, items, {
      width: 1920,
      height: 1080,
    });
    expect(rect.height).toBe(Math.max(0, 1080 - (1060 + 32 + 4)));
  });
});
