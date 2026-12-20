import type { MediaCandidate } from './types';

export interface PointerMediaProbe {
  media?: {
    url?: string;
    kind?: string;
    width?: number;
    height?: number;
    label?: string;
  } | null;
  backgrounds?: string[];
}

const ALLOWED_SCHEMES = ['http:', 'https:', 'data:', 'blob:'];
const MEDIA_KINDS = new Set(['img', 'video', 'audio', 'poster']);

function isAllowedSource(url: string): boolean {
  const lower = url.toLowerCase();
  return ALLOWED_SCHEMES.some((scheme) => lower.startsWith(scheme));
}

/**
 * Choose the saveable resource from a page probe: element media first, then the
 * nearest ancestor background image.
 */
export function pickPointerMedia(probe: PointerMediaProbe | null): MediaCandidate | null {
  if (!probe) return null;

  const media = probe.media;
  if (media && typeof media.url === 'string' && isAllowedSource(media.url)) {
    const kind = typeof media.kind === 'string' && MEDIA_KINDS.has(media.kind) ? media.kind : 'img';
    return {
      id: `pointer:${media.url}`,
      kind,
      url: media.url,
      pageUrl: '',
      width: Number.isFinite(media.width) ? media.width : undefined,
      height: Number.isFinite(media.height) ? media.height : undefined,
      label: typeof media.label === 'string' ? media.label : undefined,
    } as MediaCandidate;
  }

  for (const raw of probe.backgrounds ?? []) {
    if (typeof raw !== 'string' || !isAllowedSource(raw)) continue;
    return {
      id: `pointer:${raw}`,
      kind: 'background',
      url: raw,
      pageUrl: '',
    } as MediaCandidate;
  }

  return null;
}

/** Page script returning a PointerMediaProbe for a viewport coordinate. */
export function buildPointerMediaScript(x: number, y: number): string {
  return `(() => {
  const X = ${JSON.stringify(Math.round(x))};
  const Y = ${JSON.stringify(Math.round(y))};
  const element = document.elementFromPoint(X, Y);
  if (!element) return null;
  const resolve = (raw) => {
    if (!raw) return '';
    try { return new URL(raw, document.baseURI).href; } catch { return ''; }
  };
  const media = (() => {
    const resolveUrl = (value) => value || '';
    const candidates = [];
    for (const node of Array.from(document.querySelectorAll('img, video, audio'))) {
      const rect = node.getBoundingClientRect();
      if (X < rect.left || X > rect.right || Y < rect.top || Y > rect.bottom) continue;
      if (rect.width < 32 || rect.height < 32) continue;
      const tag = node.tagName;
      let found = null;
      if (tag === 'IMG') {
        const url = resolve(resolveUrl(node.currentSrc || node.src));
        if (url) found = { url, kind: 'img', width: node.naturalWidth || undefined, height: node.naturalHeight || undefined, label: node.alt || undefined };
      } else if (tag === 'VIDEO') {
        const url = resolve(resolveUrl(node.currentSrc || node.src));
        if (url) found = { url, kind: 'video', width: node.videoWidth || undefined, height: node.videoHeight || undefined };
        else {
          const poster = resolve(resolveUrl(node.poster));
          if (poster) found = { url: poster, kind: 'poster' };
        }
      } else if (tag === 'AUDIO') {
        const url = resolve(resolveUrl(node.currentSrc || node.src));
        if (url) found = { url, kind: 'audio' };
      }
      if (!found) continue;
      candidates.push({ area: rect.width * rect.height, found });
    }
    candidates.sort((a, b) => b.area - a.area);
    return candidates.length > 0 ? candidates[0].found : null;
  })();
  const backgrounds = [];
  const collect = (style) => {
    const value = style && style.backgroundImage;
    if (!value || value === 'none') return;
    const pattern = /url\\(\\s*(['"]?)(.*?)\\1\\s*\\)/g;
    let match;
    while ((match = pattern.exec(value)) !== null) {
      const url = resolve(match[2]);
      if (url) backgrounds.push(url);
    }
  };
  let node = element;
  while (node && node !== document.documentElement) {
    collect(getComputedStyle(node));
    collect(getComputedStyle(node, '::before'));
    collect(getComputedStyle(node, '::after'));
    node = node.parentElement;
  }
  return { media, backgrounds };
})()`;
}
