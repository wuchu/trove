/**
 * Deterministic tab identity derived from a URL, used when a page declares no
 * usable favicon. Pure so the mapping is testable without rendering.
 */

export interface TabIdentityTile {
  letter: string;
  hue: number;
}

/** `hue` is a stable 0-359 degree value derived from the host, never from Math.random. */
const TILE_HUES = 360;

const PLACEHOLDER_URLS = new Set(['', 'about:blank']);

export function isPlaceholderPageUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  // The main process normalizes the built-in start page to about:blank; a raw
  // UI page URL can still reach the strip, so it is treated the same way.
  return PLACEHOLDER_URLS.has(url) || url.startsWith('file://');
}

export function tabHostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (!host) return null;
    return host.startsWith('www.') ? host.slice(4) : host;
  } catch {
    return null;
  }
}

/**
 * Shown in the tab's identity slot when no favicon resolved. The start page and
 * unparseable URLs return null so the caller can fall back to the application
 * tile rather than an arbitrary letter.
 */
export function tabIdentityTile(url: string | null | undefined): TabIdentityTile | null {
  if (isPlaceholderPageUrl(url)) return null;
  const host = tabHostOf(url);
  if (!host) return null;

  const letter = [...host][0];
  if (!/[a-z0-9]/.test(letter)) return null;

  let hash = 0;
  for (let index = 0; index < host.length; index += 1) {
    hash = (hash * 31 + host.charCodeAt(index)) | 0;
  }
  return { letter: letter.toUpperCase(), hue: Math.abs(hash) % TILE_HUES };
}
