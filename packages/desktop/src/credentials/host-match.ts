/**
 * Host canonicalization for Keychain lookups. Matching stays exact: only the
 * visited hostname and its single-leading-`www.` form are eligible.
 */
export function parseHttpsHost(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:') return null;
    return normalizeHost(url.hostname);
  } catch {
    return null;
  }
}

export function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, '');
}

/** Key used by the local username index; `www.` variants share one bucket. */
export function canonicalIndexHost(host: string): string {
  const normalized = normalizeHost(host);
  return normalized.startsWith('www.') ? normalized.slice(4) : normalized;
}

/** Keychain `server` candidates for a page host, most specific first. */
export function keychainServersForHost(host: string): string[] {
  const normalized = normalizeHost(host);
  if (!normalized) return [];
  const canonical = canonicalIndexHost(normalized);
  return canonical === normalized ? [normalized] : [normalized, canonical];
}
