/** Chat presentation: hidden, floating sidecar, or docked right column. */
export type ChatDock = 'off' | 'floating' | 'docked';

/**
 * Pick the chat presentation for a visible chat. Native macOS child windows can
 * float beside the app when there is enough screen room; everywhere else the
 * chat embeds in the main window.
 */
export function resolveChatDock(options: {
  nativeAvailable: boolean;
  fullscreen: boolean;
  spaceRight: number;
}): Exclude<ChatDock, 'off'> {
  if (!options.nativeAvailable || options.fullscreen) return 'docked';
  return options.spaceRight < CHAT_DOCK_THRESHOLD ? 'docked' : 'floating';
}

/** Full-width custom title band at the top of the window. */
export const TITLEBAR_HEIGHT = 44;
/** Leading space reserved for the native macOS traffic lights. */
export const TRAFFIC_LIGHT_RESERVE_WIDTH = 80;
/** Height of the address row under the title band. */
const TOOLBAR_ROW_HEIGHT = 52;
/** Content top: title band plus address row. */
export const TOOLBAR_HEIGHT = TITLEBAR_HEIGHT + TOOLBAR_ROW_HEIGHT;
/** Docked chat column width; the floating sidecar uses the same 400px width. */
export const CHAT_DOCK_WIDTH = 400;
/** Capture panel width when the user has never resized it. */
export const CAPTURE_WIDTH = 320;
export const CAPTURE_MIN_WIDTH = 280;
export const CAPTURE_MAX_WIDTH = 720;
/** Page content floor kept while the window leaves room for the capture panel. */
export const CAPTURE_CONTENT_MIN_WIDTH = 480;

/** Clamp a persisted Capture panel width to the preferred-width bounds. */
export function normalizeCapturePanelWidth(value: unknown): number {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : CAPTURE_WIDTH;
  return Math.min(CAPTURE_MAX_WIDTH, Math.max(CAPTURE_MIN_WIDTH, Math.round(numeric)));
}
export const OMNIBOX_ROW_HEIGHT = 36;
export const OMNIBOX_PANEL_PADDING = 8;
export const OMNIBOX_MAX_ROWS = 8;
export const PERMISSION_BUBBLE_GAP = 4;
export const PERMISSION_BUBBLE_MIN_WIDTH = 320;
export const PERMISSION_BUBBLE_MAX_WIDTH = 420;
/** Space required to the right of the main window before the chat docks. */
const CHAT_DOCK_THRESHOLD = 380;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface WindowSize {
  width: number;
  height: number;
}

interface LayoutOptions {
  chatDock?: ChatDock;
  captureOpen?: boolean;
  /** Persisted preferred Capture panel width; omitted means the 320px default. */
  captureWidth?: number;
  /** Internal page tabs never host the capture panel. */
  internalTab?: boolean;
}

export interface ViewLayout {
  chrome: Rect;
  content: Rect;
  /** Opaque fallback behind all content views; excludes the chat and capture docks. */
  backdrop: Rect;
  contentTop: number;
  chatRect: Rect | null;
  /** Capture panel rectangle; null while the panel is closed or an internal tab is active. */
  captureRect: Rect | null;
}

function isChatDocked(options: LayoutOptions): boolean {
  return options.chatDock === 'docked';
}

function resolveChatWidth(width: number, options: LayoutOptions): number {
  if (!isChatDocked(options)) return 0;
  return Math.min(CHAT_DOCK_WIDTH, Math.max(0, width));
}

function resolveCaptureWidth(width: number, chatWidth: number, options: LayoutOptions): number {
  if (options.captureOpen !== true || options.internalTab === true) return 0;
  const available = Math.max(0, width - chatWidth);
  const preferred = normalizeCapturePanelWidth(options.captureWidth);
  // Leave the page its content floor whenever the window can still hold both.
  const effectiveMax = Math.max(
    CAPTURE_MIN_WIDTH,
    Math.min(CAPTURE_MAX_WIDTH, available - CAPTURE_CONTENT_MIN_WIDTH)
  );
  return Math.min(available, Math.max(CAPTURE_MIN_WIDTH, Math.min(preferred, effectiveMax)));
}

export function computeLayout(size: WindowSize, options: LayoutOptions = {}): ViewLayout {
  const width = Math.max(0, Math.floor(size.width));
  const height = Math.max(0, Math.floor(size.height));
  const contentTop = TOOLBAR_HEIGHT;
  const chatWidth = resolveChatWidth(width, options);
  const captureWidth = resolveCaptureWidth(width, chatWidth, options);
  const chatRect: Rect | null =
    chatWidth > 0
      ? {
          x: Math.max(0, width - chatWidth),
          y: TITLEBAR_HEIGHT,
          width: chatWidth,
          height: Math.max(0, height - TITLEBAR_HEIGHT),
        }
      : null;

  const contentRight = Math.max(0, width - chatWidth - captureWidth);
  const captureRect: Rect | null =
    captureWidth > 0
      ? {
          x: contentRight,
          y: contentTop,
          width: captureWidth,
          height: Math.max(0, height - contentTop),
        }
      : null;

  return {
    chrome: { x: 0, y: 0, width, height },
    contentTop,
    chatRect,
    captureRect,
    content: {
      x: 0,
      y: contentTop,
      width: contentRight,
      height: Math.max(0, height - contentTop),
    },
    backdrop: {
      x: 0,
      y: contentTop,
      width: contentRight,
      height: Math.max(0, height - contentTop),
    },
  };
}

/**
 * Position the omnibox suggestion overlay directly below the address field.
 * `input` is the address field's rectangle in window coordinates; the result is
 * clamped to the window and sized by the number of suggestion rows.
 */
export function computeOmniboxOverlayRect(input: Rect, rows: number, size: WindowSize): Rect {
  const windowWidth = Math.max(0, Math.floor(size.width));
  const windowHeight = Math.max(0, Math.floor(size.height));
  const x = Math.max(0, Math.round(input.x));
  const y = Math.max(0, Math.round(input.y + input.height));
  const availableWidth = Math.max(0, windowWidth - x);
  const width = Math.min(Math.max(160, Math.round(input.width)), availableWidth);
  const rowCount = Math.max(0, Math.min(OMNIBOX_MAX_ROWS, Math.floor(rows)));
  const desired = rowCount * OMNIBOX_ROW_HEIGHT + OMNIBOX_PANEL_PADDING;
  const height = Math.max(0, Math.min(desired, windowHeight - y));
  return { x, y, width, height };
}

/**
 * Position the permission bubble just below the address field. Width follows the
 * field within fixed bounds, and the measured content height is clamped to the
 * remaining window.
 */
export function computePermissionBubbleRect(input: Rect, height: number, size: WindowSize): Rect {
  const windowWidth = Math.max(0, Math.floor(size.width));
  const windowHeight = Math.max(0, Math.floor(size.height));
  const width = Math.min(
    PERMISSION_BUBBLE_MAX_WIDTH,
    Math.max(PERMISSION_BUBBLE_MIN_WIDTH, Math.round(input.width)),
    windowWidth
  );
  const x = Math.min(Math.max(0, Math.round(input.x)), Math.max(0, windowWidth - width));
  const y = Math.max(0, Math.round(input.y + input.height + PERMISSION_BUBBLE_GAP));
  const clampedHeight = Math.max(0, Math.min(Math.round(height), windowHeight - y));
  return { x, y, width, height: clampedHeight };
}

export function computeCapturePanel(size: WindowSize, options: LayoutOptions = {}): Rect | null {
  return computeLayout(size, options).captureRect;
}

export const TOOLS_MENU_WIDTH = 240;
export const TOOLS_MENU_ROW_HEIGHT = 34;
export const TOOLS_MENU_DIVIDER_HEIGHT = 13;
export const TOOLS_MENU_PANEL_PADDING = 8;
export const TOOLS_MENU_GAP = 4;

/** Height of the tools-menu card for the given rows (dividers count separately). */
export function toolsMenuContentHeight(items: { dividerBefore?: boolean }[]): number {
  const rows = Math.max(0, items.length);
  const dividers = items.filter((item) => item.dividerBefore).length;
  return (
    rows * TOOLS_MENU_ROW_HEIGHT + dividers * TOOLS_MENU_DIVIDER_HEIGHT + TOOLS_MENU_PANEL_PADDING
  );
}

/**
 * Position the tools-menu overlay hanging from the More (three-dot) button,
 * right-aligned to its right edge, clamped to the window, sized by the menu rows.
 */
export function computeToolsMenuRect(
  anchor: Rect,
  items: { dividerBefore?: boolean }[],
  size: WindowSize
): Rect {
  const windowWidth = Math.max(0, Math.floor(size.width));
  const windowHeight = Math.max(0, Math.floor(size.height));
  const width = Math.min(TOOLS_MENU_WIDTH, windowWidth);
  const x = Math.min(
    Math.max(0, Math.round(anchor.x + anchor.width) - width),
    Math.max(0, windowWidth - width)
  );
  const y = Math.max(0, Math.round(anchor.y + anchor.height + TOOLS_MENU_GAP));
  const height = Math.min(toolsMenuContentHeight(items), Math.max(0, windowHeight - y));
  return { x, y, width, height };
}
