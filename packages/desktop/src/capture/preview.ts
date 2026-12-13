import { nativeImage } from 'electron';
import { refererHeaders } from './local-target';
import type { PageFetcher } from './target';
import type { CandidatePreviewResult } from './types';

/** Thumbnails only need to cover a 48px row at 2x DPR; larger uploads are wasted. */
const MAX_INPUT_BYTES = 2 * 1024 * 1024;
const MAX_EDGE_PX = 192;
const MAX_OUTPUT_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 8000;
const MAX_CONCURRENT_PER_TAB = 4;
const CACHE_LIMIT = 100;

export interface CandidatePreviewRequest {
  tabId: string;
  url: string;
  pageUrl?: string;
}

export function normalizePreviewUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (value.length === 0 || value.length > 4096) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function errorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message === 'too-large') return 'too-large';
  if (/abort|timeout/i.test(message)) return 'timeout';
  if (message.startsWith('HTTP ')) return 'http';
  return 'network';
}

interface TabGate {
  active: number;
  queue: Array<() => void>;
}

export class CandidatePreviewService {
  private readonly cache = new Map<string, string>();
  private readonly inflight = new Map<string, Promise<CandidatePreviewResult>>();
  private readonly gates = new Map<string, TabGate>();

  get(fetcher: PageFetcher, request: CandidatePreviewRequest): Promise<CandidatePreviewResult> {
    const url = normalizePreviewUrl(request.url);
    if (!url) return Promise.resolve({ ok: false, error: 'invalid-url' });
    if (!request.tabId) return Promise.resolve({ ok: false, error: 'invalid-tab' });

    const cached = this.cache.get(url);
    if (cached) {
      // Refresh recency so the LRU keeps actively displayed previews.
      this.cache.delete(url);
      this.cache.set(url, cached);
      return Promise.resolve({ ok: true, dataUrl: cached });
    }

    const pending = this.inflight.get(url);
    if (pending) return pending;

    const result = this.withinTab(request.tabId, () =>
      this.load(fetcher, url, request.pageUrl)
    ).then((preview) => {
      if (preview.ok) this.store(url, preview.dataUrl);
      this.inflight.delete(url);
      return preview;
    });
    this.inflight.set(url, result);
    return result;
  }

  private store(url: string, dataUrl: string): void {
    this.cache.set(url, dataUrl);
    while (this.cache.size > CACHE_LIMIT) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  private async withinTab<T>(tabId: string, task: () => Promise<T>): Promise<T> {
    let gate = this.gates.get(tabId);
    if (!gate) {
      gate = { active: 0, queue: [] };
      this.gates.set(tabId, gate);
    }
    if (gate.active >= MAX_CONCURRENT_PER_TAB) {
      await new Promise<void>((resolve) => gate.queue.push(resolve));
    }
    gate.active += 1;
    try {
      return await task();
    } finally {
      gate.active -= 1;
      const next = gate.queue.shift();
      if (next) next();
      else if (gate.active === 0) this.gates.delete(tabId);
    }
  }

  private async load(
    fetcher: PageFetcher,
    url: string,
    pageUrl?: string
  ): Promise<CandidatePreviewResult> {
    try {
      const bytes = await fetcher.fetchBytes(url, {
        headers: refererHeaders(pageUrl ?? ''),
        maxBytes: MAX_INPUT_BYTES,
        timeoutMs: FETCH_TIMEOUT_MS,
      });
      if (bytes.length === 0) return { ok: false, error: 'empty' };

      const image = nativeImage.createFromBuffer(bytes);
      if (image.isEmpty()) return { ok: false, error: 'invalid-image' };

      const { width, height } = image.getSize();
      const scaled =
        width > MAX_EDGE_PX || height > MAX_EDGE_PX
          ? image.resize(width >= height ? { width: MAX_EDGE_PX } : { height: MAX_EDGE_PX })
          : image;
      const png = scaled.toPNG();
      if (png.length === 0 || png.length > MAX_OUTPUT_BYTES) {
        return { ok: false, error: 'invalid-image' };
      }
      return { ok: true, dataUrl: `data:image/png;base64,${png.toString('base64')}` };
    } catch (error) {
      return { ok: false, error: errorCode(error) };
    }
  }
}

export const candidatePreviewService = new CandidatePreviewService();
