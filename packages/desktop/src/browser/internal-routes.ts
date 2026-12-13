import type { MessageKey } from 'i18n';

export type InternalRouteId = 'start' | 'library' | 'tags' | 'automations' | 'settings';

export interface InternalRouteDefinition {
  id: InternalRouteId;
  /** URL host, e.g. `library` in `trove://library/`. */
  host: string;
  /** Built HTML entry relative to the UI build root. */
  entry: string;
  titleKey: MessageKey;
}

export const INTERNAL_ROUTES: Record<InternalRouteId, InternalRouteDefinition> = {
  start: {
    id: 'start',
    host: 'start',
    entry: 'pages/static/start.html',
    titleKey: 'nav.start',
  },
  library: {
    id: 'library',
    host: 'library',
    entry: 'pages/library.html',
    titleKey: 'nav.library',
  },
  tags: {
    id: 'tags',
    host: 'tags',
    entry: 'pages/tags.html',
    titleKey: 'nav.tags',
  },
  automations: {
    id: 'automations',
    host: 'automations',
    entry: 'pages/automations.html',
    titleKey: 'nav.automations',
  },
  settings: {
    id: 'settings',
    host: 'settings',
    entry: 'pages/desktop-settings.html',
    titleKey: 'nav.settings',
  },
};

export const INTERNAL_ROUTE_IDS: InternalRouteId[] = [
  'start',
  'library',
  'tags',
  'automations',
  'settings',
];

export const START_ROUTE_URL = 'trove://start/';

const ROUTE_BY_HOST = new Map<string, InternalRouteDefinition>(
  Object.values(INTERNAL_ROUTES).map((route) => [route.host, route])
);

export function isInternalRouteId(value: unknown): value is InternalRouteId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(INTERNAL_ROUTES, value);
}

export function internalRouteForHost(host: string): InternalRouteDefinition | null {
  return ROUTE_BY_HOST.get(host.toLowerCase()) ?? null;
}

/** Parse any well-formed `trove://<host><path>` URL, regardless of route knowledge. */
export function parseTroveUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'trove:' || !url.hostname) return null;
    return url;
  } catch {
    return null;
  }
}

export function isTroveUrl(raw: string): boolean {
  return parseTroveUrl(raw) !== null;
}

/**
 * Canonical display/load form for an internal URL: lower-case host, an explicit
 * `/` path when none was provided, and any query string preserved.
 */
export function canonicalTroveUrl(raw: string): string | null {
  const url = parseTroveUrl(raw);
  if (!url) return null;
  const path = url.pathname && url.pathname !== '' ? url.pathname : '/';
  return `${url.protocol}//${url.hostname.toLowerCase()}${path}${url.search}`;
}

/** The route definition for a canonical internal URL, when both host and path resolve. */
export function internalRouteForUrl(raw: string): InternalRouteDefinition | null {
  const url = parseTroveUrl(raw);
  if (!url) return null;
  if (url.pathname && url.pathname !== '/') return null;
  return internalRouteForHost(url.hostname);
}
