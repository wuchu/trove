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
