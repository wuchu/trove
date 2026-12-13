import { canonicalTroveUrl, isTroveUrl } from './internal-routes';

export interface BrowserSessionEntry {
  kind: 'page' | 'internal';
  url: string;
}

export interface BrowserSessionState {
  version: 3;
  entries: BrowserSessionEntry[];
  activeIndex: number;
}

const MAX_ENTRIES = 20;

function normalizeEntry(kind: unknown, url: unknown): BrowserSessionEntry | null {
  if (typeof url !== 'string') return null;
  if (kind === 'internal') {
    const canonical = isTroveUrl(url) ? canonicalTroveUrl(url) : null;
    return canonical ? { kind: 'internal', url: canonical } : null;
  }
  if (kind !== 'page') return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return { kind: 'page', url: parsed.toString() };
  } catch {
    return null;
  }
}

export function serializeBrowserSession(
  entries: BrowserSessionEntry[],
  activeIndex: number
): BrowserSessionState {
  const valid = entries
    .map((entry) => normalizeEntry(entry.kind, entry.url))
    .filter((entry): entry is BrowserSessionEntry => entry !== null)
    .slice(0, MAX_ENTRIES);
  const index =
    valid.length === 0 ? 0 : Math.max(0, Math.min(valid.length - 1, Math.trunc(activeIndex)));
  return { version: 3, entries: valid, activeIndex: index };
}

export function parseBrowserSession(raw: unknown): BrowserSessionState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;

  let entries: BrowserSessionEntry[] | null = null;
  if ((record.version === 1 || record.version === 2) && Array.isArray(record.pages)) {
    entries = record.pages
      .map((url) => normalizeEntry('page', url))
      .filter((entry): entry is BrowserSessionEntry => entry !== null);
  } else if (record.version === 3 && Array.isArray(record.entries)) {
    entries = record.entries
      .map((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
        const item = entry as Record<string, unknown>;
        return normalizeEntry(item.kind, item.url);
      })
      .filter((entry): entry is BrowserSessionEntry => entry !== null);
  }

  if (!entries) return null;
  const limited = entries.slice(0, MAX_ENTRIES);
  if (limited.length === 0) return null;
  const rawIndex =
    typeof record.activeIndex === 'number'
      ? record.activeIndex
      : typeof record.activePageIndex === 'number'
        ? record.activePageIndex
        : 0;
  const activeIndex = Math.max(0, Math.min(limited.length - 1, Math.trunc(rawIndex)));
  return { version: 3, entries: limited, activeIndex };
}
