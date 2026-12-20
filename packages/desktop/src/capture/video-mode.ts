import type { VideoMode } from './types';

export interface VideoCaptureHostSetting {
  mode: 'buffer-only' | 're-download';
  fillGaps: boolean;
}

export interface ResolvedVideoCapture {
  mode: VideoMode;
  gapFill: boolean;
}

const OFF: ResolvedVideoCapture = { mode: 'off', gapFill: false };

function normalizeHostSuffix(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^\*?\./, '');
}

export function hostMatchesSuffix(host: string, suffix: string): boolean {
  const normalizedHost = host.trim().toLowerCase();
  const normalizedSuffix = normalizeHostSuffix(suffix);
  if (!normalizedHost || !normalizedSuffix) return false;
  return normalizedHost === normalizedSuffix || normalizedHost.endsWith(`.${normalizedSuffix}`);
}

/**
 * Pick the video settings for a URL. A configured domain entry applies its mode
 * and gap fill; an unconfigured host stays off.
 */
export function resolveVideoCapture(
  url: string | undefined,
  byHost: Readonly<Record<string, VideoCaptureHostSetting>> | undefined
): ResolvedVideoCapture {
  if (!url || !byHost) return OFF;
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return OFF;
  }

  let bestSuffix = '';
  let resolved = OFF;
  for (const [suffix, setting] of Object.entries(byHost)) {
    if (!setting) continue;
    if (setting.mode !== 'buffer-only' && setting.mode !== 're-download') continue;
    if (!hostMatchesSuffix(host, suffix)) continue;
    if (suffix.length > bestSuffix.length) {
      bestSuffix = suffix;
      resolved = { mode: setting.mode, gapFill: setting.fillGaps === true };
    }
  }
  return resolved;
}
