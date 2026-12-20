import {
  DEFAULT_CAPTURE_CONFIG,
  type CaptureConfig,
  type CaptureEventInput,
  type CaptureSessionSnapshot,
  type CaptureSink,
  type CaptureStatus,
  type CompletedTrack,
} from './types';
import { CaptureSessionStore } from './session-store';
import { PageSession } from './page-session';
import { TrackPairer, type Muxer, type TrackPair } from './mux';
import type { CaptureTarget } from './target';
import { resolveVideoCapture, type VideoCaptureHostSetting } from './video-mode';

interface CaptureRunnerOptions {
  tabId: string;
  sink: CaptureSink;
  muxer: Muxer;
  config?: Partial<CaptureConfig>;
  onState?: (snapshot: CaptureSessionSnapshot) => void;
}

/** One tab's capture state: session store, live page session, and overrides. */
export class CaptureRunner {
  readonly tabId: string;
  private readonly sink: CaptureSink;
  private readonly muxer: Muxer;
  private readonly session: CaptureSessionStore;
  private config: CaptureConfig;
  private pageSession: PageSession | null = null;
  private pairer: TrackPairer | null = null;
  private active = false;
  private videoCaptureByHost: Readonly<Record<string, VideoCaptureHostSetting>> = {};

  constructor(options: CaptureRunnerOptions) {
    this.tabId = options.tabId;
    this.sink = options.sink;
    this.muxer = options.muxer;
    this.config = { ...DEFAULT_CAPTURE_CONFIG, ...options.config };
    this.session = new CaptureSessionStore(options.tabId, options.onState);
    this.session.setVideoMode(this.config.videoMode);
    this.session.setGapFill(this.config.gapFill);
  }

  isActive(): boolean {
    return this.active;
  }

  getSnapshot(): CaptureSessionSnapshot {
    return this.session.snapshot();
  }

  /** Apply per-domain video settings; later observations use the new values. */
  setVideoCaptureByHost(byHost: Readonly<Record<string, VideoCaptureHostSetting>>): void {
    this.videoCaptureByHost = { ...byHost };
  }

  /** Record a one-shot outcome in this tab's feed without a session event. */
  recordActivity(input: CaptureEventInput): void {
    this.session.recordActivity(input);
  }

  applyConfig(update: Partial<CaptureConfig>): void {
    this.config = { ...this.config, ...update };
    this.pageSession?.updateConfig(update);
  }

  async start(target: CaptureTarget, view: 'page' | 'agent'): Promise<void> {
    if (this.active) return;

    const resolved = resolveVideoCapture(target.getUrl(), this.videoCaptureByHost);
    this.config.videoMode = resolved.mode;
    this.config.gapFill = resolved.gapFill;
    this.session.setVideoMode(resolved.mode);
    this.session.setGapFill(resolved.gapFill);

    this.session.start({
      pageUrl: target.getUrl(),
      view,
      target: target.kind,
      targetId: target.id,
      targetLabel: target.label,
    });
    this.pairer = new TrackPairer({
      onPair: (pair) => {
        void this.muxPair(pair);
      },
      onUnpaired: (track) => {
        void this.saveStandalone(track);
      },
    });

    const pageSession = new PageSession(target, this.config, {
      onEvent: (event) => {
        this.session.record(event);
        if (event.kind === 'detached' && event.reason !== 'requested') {
          void this.stop(String(event.reason ?? 'detached'), 'error');
        }
      },
      onImage: (input) => {
        void this.saveImage(input);
      },
      onTrack: (track) => {
        this.pairer?.add(track);
      },
      resolveVideoConfig: (url) => resolveVideoCapture(url, this.videoCaptureByHost),
    });

    try {
      await pageSession.attach();
    } catch (error) {
      this.pairer.dispose();
      this.pairer = null;
      this.session.stop(String(error), 'error');
      throw error;
    }

    this.pageSession = pageSession;
    this.active = true;
  }

  async stop(reason?: string, status: CaptureStatus = 'stopped'): Promise<void> {
    const pageSession = this.pageSession;
    this.pageSession = null;
    this.active = false;

    if (pageSession) {
      await pageSession.detach().catch(() => undefined);
    }

    const pairer = this.pairer;
    this.pairer = null;
    pairer?.flush();
    pairer?.dispose();

    this.session.stop(reason, status);
    this.config.videoMode = 'off';
    this.config.gapFill = false;
    this.session.setVideoMode('off');
    this.session.setGapFill(false);
  }

  private async saveImage(input: {
    bytes: Buffer;
    mimeType: string;
    sourceUrl: string;
    pageUrl: string;
    capturedAt: string;
  }): Promise<void> {
    try {
      const saved = await this.sink.save({
        bytes: input.bytes,
        mimeType: input.mimeType,
        sourceUrl: input.sourceUrl,
        pageUrl: input.pageUrl,
        capturedAt: input.capturedAt,
      });
      this.session.record({
        kind: saved.duplicate ? 'image-duplicate' : 'image-saved',
        hash: saved.hash,
        size: saved.size,
        mimeType: saved.mimeType,
        sourceUrl: input.sourceUrl,
      });
    } catch (error) {
      this.session.record({
        kind: 'image-failed',
        url: input.sourceUrl,
        error: String(error),
      });
    }
  }

  private async muxPair(pair: TrackPair): Promise<void> {
    this.session.record({
      kind: 'video-muxing',
      videoUrl: pair.video.sourceUrl,
      audioUrl: pair.audio.sourceUrl,
    });

    try {
      const bytes = await this.muxer.mux(pair.video, pair.audio);
      const saved = await this.sink.save({
        bytes,
        mimeType: 'video/mp4',
        sourceUrl: pair.video.sourceUrl,
        pageUrl: pair.video.pageUrl,
      });
      this.session.record({
        kind: saved.duplicate ? 'video-duplicate' : 'video-muxed',
        hash: saved.hash,
        size: saved.size,
        mimeType: saved.mimeType,
        sourceUrl: pair.video.sourceUrl,
        trackKind: 'av',
      });
    } catch (error) {
      this.session.record({
        kind: 'video-mux-failed',
        url: pair.video.sourceUrl,
        error: String(error),
      });
      await this.saveStandalone(pair.video);
      await this.saveStandalone(pair.audio);
    }
  }

  private async saveStandalone(track: CompletedTrack): Promise<void> {
    try {
      const saved = await this.sink.save({
        bytes: track.bytes,
        mimeType: track.mimeType,
        sourceUrl: track.sourceUrl,
        pageUrl: track.pageUrl,
      });
      const unpaired = track.trackKind !== 'av';
      this.session.record({
        kind: saved.duplicate ? 'video-duplicate' : 'video-saved',
        hash: saved.hash,
        size: saved.size,
        mimeType: saved.mimeType,
        sourceUrl: track.sourceUrl,
        trackKind: track.trackKind,
        via: track.via,
        unpaired,
      });
      if (unpaired) {
        this.session.record({ kind: 'video-incomplete', url: track.sourceUrl });
      }
    } catch (error) {
      this.session.record({
        kind: 'video-failed',
        url: track.sourceUrl,
        error: String(error),
        trackKind: track.trackKind,
      });
    }
  }
}
