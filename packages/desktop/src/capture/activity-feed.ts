import type { CaptureActivityEntry, CaptureEventInput, CaptureOutcomeStatus } from './types';

export const MAX_ACTIVITY_ENTRIES = 50;

const FAILED_KINDS = new Set([
  'image-failed',
  'video-failed',
  'video-mux-failed',
  'capture-error',
  'video-stream-failed',
  'stream-resource-content-failed',
]);

const SAVED_KINDS = new Set(['image-saved', 'video-saved', 'video-muxed']);
const DUPLICATE_KINDS = new Set(['image-duplicate', 'video-duplicate']);
const SKIPPED_KINDS = new Set([
  'image-skipped',
  'video-skipped',
  'video-gap-skipped',
  'video-incomplete',
]);
const PROCESSING_KINDS = new Set([
  'video-candidate',
  'video-downloading',
  'video-downloaded',
  'video-assembled',
  'video-muxing',
  'video-gap-fill',
  'video-gap-filled',
  'video-gap-failed',
]);
const IGNORED_KINDS = new Set([
  'attached',
  'detached',
  'session-started',
  'session-stopped',
  'session-error',
]);

export function eventOutcome(kind: string): CaptureOutcomeStatus | null {
  if (FAILED_KINDS.has(kind)) return 'failed';
  if (SAVED_KINDS.has(kind)) return 'saved';
  if (DUPLICATE_KINDS.has(kind)) return 'skipped';
  if (SKIPPED_KINDS.has(kind)) return 'skipped';
  if (PROCESSING_KINDS.has(kind)) return 'processing';
  return null;
}

function eventUrl(event: CaptureEventInput): string {
  for (const key of ['url', 'sourceUrl', 'videoUrl']) {
    const value = event[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return '';
}

function eventKind(event: CaptureEventInput): string {
  const track = event.trackKind;
  if (track === 'audio') return 'audio';
  if (track === 'video' || track === 'av') return 'video';
  if (event.kind.startsWith('image-')) return 'image';
  if (event.kind.includes('video')) return 'video';
  return 'media';
}

function numberField(event: CaptureEventInput, key: string): number | undefined {
  const value = event[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function stringField(event: CaptureEventInput, key: string): string | undefined {
  const value = event[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Fold one capture event into the tab feed. Entries are keyed by source URL;
 * a final outcome may replace a processing placeholder, but processing events
 * never downgrade a settled entry. The newest {@link MAX_ACTIVITY_ENTRIES}
 * entries are kept.
 */
export function applyCaptureEvent(
  feed: readonly CaptureActivityEntry[],
  event: CaptureEventInput
): CaptureActivityEntry[] {
  if (IGNORED_KINDS.has(event.kind)) return feed as CaptureActivityEntry[];
  const status = eventOutcome(event.kind);
  if (!status) return feed as CaptureActivityEntry[];

  const url = eventUrl(event);
  if (!url) return feed as CaptureActivityEntry[];

  const at =
    typeof event.at === 'string' && event.at.length > 0 ? event.at : new Date().toISOString();
  const existingIndex = feed.findIndex((entry) => entry.sourceUrl === url);
  const next: CaptureActivityEntry = {
    id: url,
    status,
    kind: eventKind(event),
    at,
    sourceUrl: url,
    pageUrl: stringField(event, 'pageUrl') ?? feed[existingIndex]?.pageUrl,
    mimeType: stringField(event, 'mimeType') ?? feed[existingIndex]?.mimeType,
    size: numberField(event, 'size') ?? feed[existingIndex]?.size,
    hash: stringField(event, 'hash') ?? feed[existingIndex]?.hash,
    reason:
      status === 'skipped' && DUPLICATE_KINDS.has(event.kind)
        ? 'duplicate'
        : stringField(event, 'reason'),
    duplicate: DUPLICATE_KINDS.has(event.kind) ? true : feed[existingIndex]?.duplicate,
    width: numberField(event, 'width') ?? feed[existingIndex]?.width,
    height: numberField(event, 'height') ?? feed[existingIndex]?.height,
  };

  if (existingIndex === -1) {
    return [next, ...feed].slice(0, MAX_ACTIVITY_ENTRIES);
  }

  const previous = feed[existingIndex];
  if (previous.status !== 'processing' && status === 'processing') {
    return feed as CaptureActivityEntry[];
  }

  const updated = [...feed];
  updated[existingIndex] = next;
  return updated;
}
