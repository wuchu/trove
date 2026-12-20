import {
  DEFAULT_CAPTURE_CONFIG,
  type CaptureConfig,
  type CaptureSessionSnapshot,
  type CaptureSink,
} from './types';
import type { CaptureEventInput, CaptureStatus, MediaCandidate } from './types';
import type { Muxer } from './mux';
import { saveCandidates, type OneShotSaveResult } from './one-shot';
import type { CaptureTarget } from './target';
import { CaptureRunner } from './capture-runner';
import type { VideoCaptureHostSetting } from './video-mode';

interface CaptureManagerOptions {
  sink: CaptureSink;
  muxer: Muxer;
  onState?: (snapshot: CaptureSessionSnapshot) => void;
  config?: Partial<CaptureConfig>;
}

/** Owns one capture runner per page tab plus shared capture configuration. */
export class CaptureManager {
  private readonly sink: CaptureSink;
  private readonly muxer: Muxer;
  private readonly onState?: (snapshot: CaptureSessionSnapshot) => void;
  private readonly runners = new Map<string, CaptureRunner>();
  private config: CaptureConfig;
  private videoCaptureByHost: Record<string, VideoCaptureHostSetting> = {};

  constructor(options: CaptureManagerOptions) {
    this.sink = options.sink;
    this.muxer = options.muxer;
    this.onState = options.onState;
    this.config = { ...DEFAULT_CAPTURE_CONFIG, ...options.config };
  }

  isCapturing(tabId: string): boolean {
    return this.runners.get(tabId)?.isActive() ?? false;
  }

  capturingTabIds(): string[] {
    return [...this.runners.entries()]
      .filter(([, runner]) => runner.isActive())
      .map(([tabId]) => tabId);
  }

  getSnapshot(tabId: string): CaptureSessionSnapshot | null {
    return this.runners.get(tabId)?.getSnapshot() ?? null;
  }

  setVideoCaptureByHost(byHost: Readonly<Record<string, VideoCaptureHostSetting>>): void {
    this.videoCaptureByHost = { ...byHost };
    for (const runner of this.runners.values()) {
      runner.setVideoCaptureByHost(this.videoCaptureByHost);
    }
  }

  setSizeLimits(limits: { maxImageBytes?: number; maxVideoBytes?: number }): void {
    const update: Partial<CaptureConfig> = {};
    if (typeof limits.maxImageBytes === 'number' && limits.maxImageBytes > 0) {
      update.maxImageBytes = Math.floor(limits.maxImageBytes);
    }
    if (typeof limits.maxVideoBytes === 'number' && limits.maxVideoBytes > 0) {
      update.maxVideoBytes = Math.floor(limits.maxVideoBytes);
      update.maxStreamBytes = Math.floor(limits.maxVideoBytes);
    }
    this.applyConfig(update);
  }

  setCaptureVideos(enabled: boolean): void {
    this.applyConfig({ captureVideos: enabled });
  }

  setEnabledVideoTypes(types: string[]): void {
    this.applyConfig({ enabledVideoTypes: [...types] });
  }

  async start(tabId: string, target: CaptureTarget, view: 'page' | 'agent'): Promise<void> {
    await this.ensureRunner(tabId).start(target, view);
  }

  async stop(tabId: string, reason?: string, status: CaptureStatus = 'stopped'): Promise<void> {
    await this.runners.get(tabId)?.stop(reason, status);
  }

  async dispose(tabId: string): Promise<void> {
    const runner = this.runners.get(tabId);
    if (!runner) return;
    await runner.stop();
    this.runners.delete(tabId);
  }

  async stopAll(): Promise<void> {
    await Promise.all(
      [...this.runners.values()].map((runner) => runner.stop().catch(() => undefined))
    );
  }

  /** Save agent-selected candidates as one-shot saves outside a session. */
  async saveSelected(
    _tabId: string,
    target: CaptureTarget,
    candidates: MediaCandidate[]
  ): Promise<OneShotSaveResult> {
    return saveCandidates(target, candidates, this.sink, {
      maxBytes: this.config.maxImageBytes,
      attempts: 2,
      retryDelayMs: 150,
    });
  }

  /**
   * Save one resource resolved from the page context menu. Runs the one-shot
   * pipeline and records the outcome in the tab feed without a session.
   */
  async savePointerSource(
    tabId: string,
    target: CaptureTarget,
    candidate: MediaCandidate
  ): Promise<OneShotSaveResult> {
    const videoish =
      candidate.kind === 'video' ||
      candidate.kind === 'poster' ||
      candidate.kind === 'audio' ||
      (candidate.mimeType ?? '').startsWith('video/') ||
      (candidate.mimeType ?? '').startsWith('audio/');
    const result = await saveCandidates(target, [candidate], this.sink, {
      maxBytes: videoish ? this.config.maxVideoBytes : this.config.maxImageBytes,
      attempts: 2,
      retryDelayMs: 150,
    });
    this.ensureRunner(tabId).recordActivity(pointerFeedEvent(candidate, result, videoish));
    return result;
  }

  private ensureRunner(tabId: string): CaptureRunner {
    const existing = this.runners.get(tabId);
    if (existing) return existing;
    const runner = new CaptureRunner({
      tabId,
      sink: this.sink,
      muxer: this.muxer,
      config: this.config,
      onState: this.onState,
    });
    runner.setVideoCaptureByHost(this.videoCaptureByHost);
    this.runners.set(tabId, runner);
    return runner;
  }

  private applyConfig(update: Partial<CaptureConfig>): void {
    if (Object.keys(update).length === 0) return;
    this.config = { ...this.config, ...update };
    for (const runner of this.runners.values()) {
      runner.applyConfig(update);
    }
  }
}

function pointerFeedEvent(
  candidate: MediaCandidate,
  result: OneShotSaveResult,
  videoish: boolean
): CaptureEventInput {
  const base = {
    url: candidate.url,
    pageUrl: candidate.pageUrl,
    width: candidate.width,
    height: candidate.height,
  };
  const item = result.items?.[0];
  if (item) {
    return {
      ...base,
      kind: item.duplicate
        ? videoish
          ? 'video-duplicate'
          : 'image-duplicate'
        : videoish
          ? 'video-saved'
          : 'image-saved',
      hash: item.hash,
      size: item.size,
      mimeType: item.mimeType,
    };
  }
  if (result.failed > 0) {
    return { ...base, kind: videoish ? 'video-failed' : 'image-failed', error: 'save-failed' };
  }
  return {
    ...base,
    kind: videoish ? 'video-skipped' : 'image-skipped',
    reason: 'unsupported-media',
  };
}
