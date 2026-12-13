import type { WebContents } from 'electron';
import { describe, expect, it } from 'vitest';
import { createLocalCaptureTarget } from '../src/capture/local-target';

interface FetchInit {
  headers?: Record<string, string>;
  redirect?: string;
  signal?: AbortSignal;
}

function bytesOf(values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

function response(values: number[], ok = true, status = 200) {
  const bytes = bytesOf(values);
  return {
    ok,
    status,
    headers: { get: () => null },
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  };
}

function targetWithFetch(fetchImpl: (url: string, init?: FetchInit) => Promise<unknown>) {
  const contents = {
    id: 7,
    session: { fetch: fetchImpl },
    getURL: () => 'https://page.test/',
    getTitle: () => 'Page',
    executeJavaScript: async () => undefined,
    debugger: {},
  } as unknown as WebContents;
  return createLocalCaptureTarget(contents, 'page');
}

describe('LocalPageFetcher bounds', () => {
  it('forwards a caller-provided abort signal', async () => {
    let seen: FetchInit | undefined;
    const target = targetWithFetch(async (_url, init) => {
      seen = init;
      return response([1]);
    });
    const controller = new AbortController();

    await target.fetcher.fetch('https://cdn.test/a.png', { signal: controller.signal });

    expect(seen?.signal).toBe(controller.signal);
  });

  it('returns bytes within the limit and applies the timeout signal', async () => {
    let seen: FetchInit | undefined;
    const target = targetWithFetch(async (_url, init) => {
      seen = init;
      return response([1, 2]);
    });

    const bytes = await target.fetcher.fetchBytes('https://cdn.test/a.png', {
      maxBytes: 4,
      timeoutMs: 50,
    });

    expect([...bytes]).toEqual([1, 2]);
    expect(seen?.signal).toBeInstanceOf(AbortSignal);
    expect(seen?.signal?.aborted).toBe(false);
  });

  it('aborts a stalled request when the timeout elapses', async () => {
    const target = targetWithFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('The operation was aborted.', 'AbortError'))
          );
        })
    );

    await expect(
      target.fetcher.fetchBytes('https://cdn.test/slow.png', { maxBytes: 4, timeoutMs: 5 })
    ).rejects.toThrow(/abort/i);
  });

  it('rejects responses above the byte limit', async () => {
    const target = targetWithFetch(async () => response([1, 2, 3, 4, 5]));

    await expect(
      target.fetcher.fetchBytes('https://cdn.test/big.png', { maxBytes: 4 })
    ).rejects.toThrow('too-large');
  });

  it('rejects non-ok responses with the HTTP status', async () => {
    const target = targetWithFetch(async () => response([], false, 404));

    await expect(
      target.fetcher.fetchBytes('https://cdn.test/missing.png', { maxBytes: 4 })
    ).rejects.toThrow('HTTP 404');
  });

  it('sets the range header and timeout for range requests', async () => {
    let seen: FetchInit | undefined;
    const target = targetWithFetch(async (_url, init) => {
      seen = init;
      return response([9, 9]);
    });

    const result = await target.fetcher.fetchRange(
      'https://cdn.test/v.mp4',
      { start: 0, end: 1 },
      { maxBytes: 4, timeoutMs: 50 }
    );

    expect(seen?.headers?.Range).toBe('bytes=0-1');
    expect(seen?.signal).toBeInstanceOf(AbortSignal);
    expect(result.status).toBe(200);
  });
});
