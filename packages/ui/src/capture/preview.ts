import { getMediaBaseUrl } from '../console/runtime';

export type ThumbnailSize = 'small' | 'medium' | 'large';

function mediaBase(base?: string): string {
  return (base ?? getMediaBaseUrl()).replace(/\/+$/, '');
}

export function captureThumbnailUrl(
  hash: string,
  size: ThumbnailSize = 'small',
  base?: string
): string {
  return `${mediaBase(base)}/files/${hash}/thumbnail?size=${size}`;
}

export function captureFileUrl(hash: string, base?: string): string {
  return `${mediaBase(base)}/files/${hash}`;
}

export function mediaKind(mimeType: string | undefined): 'image' | 'video' | 'file' {
  if (!mimeType) return 'file';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  return 'file';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export type CandidatePreviewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; dataUrl: string }
  | { status: 'fallback' };

export type CandidatePreviewEvent =
  | { type: 'load' }
  | { type: 'ready'; dataUrl: string }
  | { type: 'fallback' };

export function initialCandidatePreview(url: string): CandidatePreviewState {
  return url.startsWith('data:') ? { status: 'ready', dataUrl: url } : { status: 'idle' };
}

export function reduceCandidatePreview(
  state: CandidatePreviewState,
  event: CandidatePreviewEvent
): CandidatePreviewState {
  switch (event.type) {
    case 'load':
      return state.status === 'ready' ? state : { status: 'loading' };
    case 'ready':
      return { status: 'ready', dataUrl: event.dataUrl };
    case 'fallback':
      return { status: 'fallback' };
    default:
      return state;
  }
}

/** Whether a source can be shown without going through the preview IPC. */
export function isDirectPreviewSource(url: string): boolean {
  return url.startsWith('data:');
}

/** Context-bound sources cannot be loaded outside the page they belong to. */
export function isContextBoundSource(url: string): boolean {
  return url.startsWith('blob:');
}
