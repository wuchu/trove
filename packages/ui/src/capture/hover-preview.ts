import type { CaptureSessionSnapshot } from '../bridge/types';
import { captureFileUrl, captureThumbnailUrl, mediaKind } from './preview';

type ActivityEntry = CaptureSessionSnapshot['activity'][number];

export const HOVER_PREVIEW_MIN_WIDTH = 140;
export const HOVER_PREVIEW_MIN_HEIGHT = 100;
export const HOVER_PREVIEW_MAX_WIDTH = 420;
export const HOVER_PREVIEW_MAX_HEIGHT = 320;
export const HOVER_PREVIEW_ERROR_WIDTH = 160;
export const HOVER_PREVIEW_ERROR_HEIGHT = 120;

const PROBE_TIMEOUT_MS = 1500;
const probeCache = new Map<string, Promise<{ width: number; height: number } | null>>();

export function fitHoverPreviewSize(
  naturalWidth?: number,
  naturalHeight?: number
): { width: number; height: number } {
  if (!naturalWidth || !naturalHeight || naturalWidth <= 0 || naturalHeight <= 0) {
    return { width: HOVER_PREVIEW_ERROR_WIDTH, height: HOVER_PREVIEW_ERROR_HEIGHT };
  }
  const scale = Math.min(
    1,
    HOVER_PREVIEW_MAX_WIDTH / naturalWidth,
    HOVER_PREVIEW_MAX_HEIGHT / naturalHeight
  );
  return {
    width: Math.min(
      HOVER_PREVIEW_MAX_WIDTH,
      Math.max(HOVER_PREVIEW_MIN_WIDTH, Math.round(naturalWidth * scale))
    ),
    height: Math.min(
      HOVER_PREVIEW_MAX_HEIGHT,
      Math.max(HOVER_PREVIEW_MIN_HEIGHT, Math.round(naturalHeight * scale))
    ),
  };
}

export function renderablePreviewSource(url: string | undefined): boolean {
  if (!url) return false;
  return /^(https?:|data:)/i.test(url);
}

function entryIsImageSource(entry: ActivityEntry): boolean {
  if (mediaKind(entry.mimeType) === 'image') return true;
  return (
    entry.kind === 'image' ||
    entry.kind === 'img' ||
    entry.kind === 'background' ||
    entry.kind === 'poster'
  );
}

/** Image URL to show in the hover preview, or null when none can render. */
export function hoverPreviewImageUrl(entry: ActivityEntry, base: string): string | null {
  const kind = mediaKind(entry.mimeType);
  if (entry.hash && kind === 'image') return captureFileUrl(entry.hash, base);
  if (entry.hash && kind === 'video') return captureThumbnailUrl(entry.hash, 'large', base);
  if (
    !entry.hash &&
    entry.status === 'skipped' &&
    !entry.duplicate &&
    entryIsImageSource(entry) &&
    renderablePreviewSource(entry.sourceUrl)
  ) {
    return entry.sourceUrl ?? null;
  }
  return null;
}

/** Load an image off-DOM to learn its intrinsic size for popover sizing. */
export function probeImageSize(
  url: string,
  timeoutMs = PROBE_TIMEOUT_MS
): Promise<{ width: number; height: number } | null> {
  const cached = probeCache.get(url);
  if (cached) return cached;

  const pending = new Promise<{ width: number; height: number } | null>((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (value: { width: number; height: number } | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    image.onload = () =>
      finish(
        image.naturalWidth > 0 && image.naturalHeight > 0
          ? { width: image.naturalWidth, height: image.naturalHeight }
          : null
      );
    image.onerror = () => finish(null);
    image.src = url;
  });
  probeCache.set(url, pending);
  return pending;
}
