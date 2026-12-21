import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { net, type Protocol } from 'electron';
import { internalRouteForHost, START_ROUTE_URL } from './browser/internal-routes';

const MIME_BY_EXT: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  wasm: 'application/wasm',
  txt: 'text/plain; charset=utf-8',
};

export type TroveResolution =
  | { kind: 'file'; filePath: string; mimeType: string }
  | { kind: 'dev'; devUrl: string }
  | { kind: 'not-found'; host: string }
  | { kind: 'forbidden' };

interface ResolveOptions {
  uiDir: string;
  devServerUrl: string | null;
}

export function mimeTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

function isWithin(root: string, candidate: string): boolean {
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  return candidate === root || candidate.startsWith(rootWithSep);
}

/**
 * Map a `trove://` request to a UI build file or a dev-server URL.
 * The host selects the route; `/` serves that route's HTML entry, and other
 * paths are build assets. Query strings are ignored for files and forwarded in
 * development.
 */
export function resolveTroveRequest(rawUrl: string, options: ResolveOptions): TroveResolution {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { kind: 'not-found', host: '' };
  }
  if (url.protocol !== 'trove:' || !url.hostname) {
    return { kind: 'not-found', host: url.hostname };
  }

  const host = url.hostname.toLowerCase();
  const route = internalRouteForHost(host);
  if (!route) return { kind: 'not-found', host };

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname || '/');
  } catch {
    return { kind: 'forbidden' };
  }
  if (pathname.includes('\0')) return { kind: 'forbidden' };

  const isEntry = pathname === '' || pathname === '/';
  const relative = isEntry ? route.entry : pathname.replace(/^\/+/, '');

  if (options.devServerUrl) {
    const base = options.devServerUrl.replace(/\/+$/, '');
    if (isEntry) return { kind: 'dev', devUrl: `${base}/${route.entry}` };
    return { kind: 'dev', devUrl: `${base}/${relative}${url.search}` };
  }

  const filePath = path.resolve(options.uiDir, relative);
  if (!isWithin(path.resolve(options.uiDir), filePath)) return { kind: 'forbidden' };
  return { kind: 'file', filePath, mimeType: mimeTypeForPath(filePath) };
}

function notFoundResponse(host: string): Response {
  const label = host ? `trove://${host.replace(/[&<>"]/g, '')}/` : 'trove://';
  const html = `<!doctype html><meta charset="utf-8"><title>Trove</title>
<style>:root{color-scheme:light dark}body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#EFEFEE;color:#34322E;font:14px/1.6 -apple-system,BlinkMacSystemFont,sans-serif}main{text-align:center}h1{font-size:20px;margin:0 0 8px}p{color:#5E5C57;margin:0 0 20px}a{color:#2C84DC}@media (prefers-color-scheme:dark){body{background:#1F1F1F;color:#E8E8E8}p{color:#9AA0A6}a{color:#5B9DFF}}</style>
<main><h1>Page not found</h1><p>${label} does not exist in this application.</p><a href="${START_ROUTE_URL}">Go to the start page</a></main>`;
  return new Response(html, {
    status: 404,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}

function errorResponse(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * Serve the application's internal pages under the `trove://` origin. The
 * scheme must already be registered as privileged before app-ready.
 */
export function registerTroveProtocol(
  protocol: Protocol,
  options: ResolveOptions & { devServerUrl: string | null }
): void {
  protocol.handle('trove', async (request) => {
    const resolution = resolveTroveRequest(request.url, options);

    if (resolution.kind === 'dev') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return errorResponse(405, 'Method not allowed');
      }
      const headers = new Headers();
      const accept = request.headers.get('accept');
      if (accept) headers.set('accept', accept);
      return net.fetch(resolution.devUrl, { method: request.method, headers });
    }

    if (resolution.kind === 'not-found') return notFoundResponse(resolution.host);
    if (resolution.kind === 'forbidden') return errorResponse(403, 'Forbidden');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed');
    }

    let stats: fs.Stats;
    try {
      stats = await fs.promises.stat(resolution.filePath);
    } catch {
      return notFoundResponse(new URL(request.url).hostname);
    }
    if (!stats.isFile()) return notFoundResponse(new URL(request.url).hostname);

    const cacheControl = /\.html?$/i.test(resolution.filePath)
      ? 'no-cache'
      : 'public, max-age=3600';
    const headers = new Headers({
      'Content-Type': resolution.mimeType,
      'Content-Length': String(stats.size),
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    });

    if (request.method === 'HEAD') return new Response(null, { status: 200, headers });

    const stream = fs.createReadStream(resolution.filePath);
    return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
      status: 200,
      headers,
    });
  });
}
