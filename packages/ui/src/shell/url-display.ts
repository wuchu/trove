/**
 * Compact address-bar display: drop the web scheme, a leading `www.`, and a
 * trailing root slash while keeping the path, query, and hash.
 */
export function elideUrl(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'trove:') {
      const routePath = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
      return `trove://${url.host}${routePath}${url.search}${url.hash}`;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return trimmed;
    const host = url.host.replace(/^www\./i, '');
    const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
    return `${host}${path}${url.search}${url.hash}`;
  } catch {
    return trimmed;
  }
}
