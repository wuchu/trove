import { describe, expect, it } from 'vitest';
import { resolveTroveRequest } from '../src/trove-protocol';

const UI_DIR = '/app/renderer/ui';

function resolve(url: string, devServerUrl: string | null = null) {
  return resolveTroveRequest(url, { uiDir: UI_DIR, devServerUrl });
}

describe('resolveTroveRequest', () => {
  it('maps a route root to its built HTML entry', () => {
    expect(resolve('trove://library/')).toEqual({
      kind: 'file',
      filePath: '/app/renderer/ui/pages/library.html',
      mimeType: 'text/html; charset=utf-8',
    });
    expect(resolve('trove://start/')).toMatchObject({
      kind: 'file',
      filePath: '/app/renderer/ui/pages/static/start.html',
    });
    expect(resolve('trove://settings/')).toMatchObject({
      kind: 'file',
      filePath: '/app/renderer/ui/pages/desktop-settings.html',
    });
  });

  it('treats a route without a trailing slash as its entry', () => {
    expect(resolve('trove://tags')).toMatchObject({
      kind: 'file',
      filePath: '/app/renderer/ui/pages/tags.html',
    });
  });

  it('maps asset paths under the route host', () => {
    expect(resolve('trove://library/assets/app.js')).toEqual({
      kind: 'file',
      filePath: '/app/renderer/ui/assets/app.js',
      mimeType: 'text/javascript; charset=utf-8',
    });
  });

  it('rejects an encoded path traversal', () => {
    expect(resolve('trove://library/%2e%2e%2fsecret.txt')).toEqual({ kind: 'forbidden' });
  });

  it('reports unknown hosts as not found', () => {
    expect(resolve('trove://unknown/')).toEqual({ kind: 'not-found', host: 'unknown' });
  });

  it('rejects non-trove requests', () => {
    expect(resolve('https://library/')).toMatchObject({ kind: 'not-found' });
  });

  it('maps to the dev server when one is configured', () => {
    expect(resolve('trove://library/', 'http://127.0.0.1:5173/')).toEqual({
      kind: 'dev',
      devUrl: 'http://127.0.0.1:5173/pages/library.html',
    });
    expect(resolve('trove://library/src/main.tsx?t=1', 'http://127.0.0.1:5173')).toEqual({
      kind: 'dev',
      devUrl: 'http://127.0.0.1:5173/src/main.tsx?t=1',
    });
  });
});
