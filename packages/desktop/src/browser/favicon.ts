/**
 * Favicon selection and caching for the Home tab strip.
 *
 * Kept free of Electron so the selection order, cache behaviour, and failure
 * tombstones are unit-testable; the caller injects the fetch-and-encode step.
 */

export const FAVICON_CACHE_MAX_ENTRIES = 64;

export type FaviconEntry = { status: 'ready'; dataUrl: string } | { status: 'missing' };

/**
 * Icons are fetched over the network, so only http(s) declarations qualify. A
 * `data:` or `file:` candidate would let a page steer the main process toward
 * local resources.
 */
export function isFetchableIconUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false;
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/** First declared icon the fetcher could actually retrieve, or null when none qualifies. */
export function pickFaviconCandidate(urls: unknown): string | null {
  if (!Array.isArray(urls)) return null;
  for (const url of urls) {
    if (isFetchableIconUrl(url)) return url;
  }
  return null;
}

export class FaviconCache {
  private readonly entries = new Map<string, FaviconEntry>();
  private readonly inflight = new Map<string, Promise<FaviconEntry>>();

  constructor(
    private readonly fetchIcon: (url: string) => Promise<string | null>,
    private readonly maxEntries = FAVICON_CACHE_MAX_ENTRIES
  ) {}

  get size(): number {
    return this.entries.size;
  }

  async resolve(url: string | null): Promise<string | null> {
    if (!url || !isFetchableIconUrl(url)) return null;

    const cached = this.read(url);
    if (cached) return this.toDataUrl(cached);

    const pending = this.inflight.get(url);
    if (pending) return this.toDataUrl(await pending);

    const promise = this.load(url);
    this.inflight.set(url, promise);
    try {
      return this.toDataUrl(await promise);
    } finally {
      this.inflight.delete(url);
    }
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }

  private async load(url: string): Promise<FaviconEntry> {
    let entry: FaviconEntry;
    try {
      const dataUrl = await this.fetchIcon(url);
      entry = dataUrl ? { status: 'ready', dataUrl } : { status: 'missing' };
    } catch (error) {
      console.warn(`[favicon] fetch failed for ${url}: ${String(error)}`);
      entry = { status: 'missing' };
    }
    this.store(url, entry);
    return entry;
  }

  private toDataUrl(entry: FaviconEntry): string | null {
    return entry.status === 'ready' ? entry.dataUrl : null;
  }

  private read(url: string): FaviconEntry | null {
    const entry = this.entries.get(url);
    if (!entry) return null;
    // Re-insert so insertion order doubles as recency order.
    this.entries.delete(url);
    this.entries.set(url, entry);
    return entry;
  }

  private store(url: string, entry: FaviconEntry): void {
    this.entries.set(url, entry);
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}
