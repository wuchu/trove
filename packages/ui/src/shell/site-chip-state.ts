export interface SiteChipState {
  visible: boolean;
  insecure: boolean;
}

/** The origin used to scope stored permission decisions; `null` for non-web URLs. */
export function originOf(raw: string): string | null {
  try {
    const url = new URL(String(raw ?? ''));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * The committed tab decides the chip: internal pages have no web origin, and
 * only `http:` is treated as insecure.
 */
export function siteChipState(tab: { kind: 'page' | 'internal'; url: string }): SiteChipState {
  if (tab.kind !== 'page') return { visible: false, insecure: false };
  const origin = originOf(tab.url);
  if (!origin) return { visible: false, insecure: false };
  return { visible: true, insecure: origin.startsWith('http://') };
}
