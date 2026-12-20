/**
 * App configuration types and defaults.
 */

import type { PromptTemplates } from './vision/prompt-templates';

export const MIN_VIDEO_SIZE_LIMIT = 1 * 1024 * 1024;
export const MAX_VIDEO_SIZE_LIMIT = 2 * 1024 * 1024 * 1024;
export const DEFAULT_MAX_VIDEO_SIZE = 200 * 1024 * 1024;
export const DEFAULT_ENABLED_VIDEO_TYPES = ['video/mp4', 'video/webm'];
export const SUPPORTED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-msvideo',
  'video/ogg',
  'video/x-matroska',
];

export const MIN_TASK_CONCURRENCY = 1;
export const MAX_TASK_CONCURRENCY = 8;
export const DEFAULT_TASK_CONCURRENCY = 1;

export type VideoCaptureMode = 'buffer-only' | 're-download';

export interface VideoCaptureHostConfig {
  mode: VideoCaptureMode;
  fillGaps: boolean;
}

/** Legacy defaults, kept only to recognize an untouched pre-change config. */
export const LEGACY_DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST: Record<string, VideoCaptureMode> = {
  'douyin.com': 'buffer-only',
  'douyinvod.com': 'buffer-only',
  'v.douyin.com': 'buffer-only',
};

const VIDEO_CAPTURE_MODES = new Set<VideoCaptureMode>(['buffer-only', 're-download']);
const MAX_VIDEO_CAPTURE_HOSTS = 100;

export interface AppConfig {
  language: string;
  promptTemplates?: PromptTemplates;
  classifyConcurrency: number;
  renameConcurrency: number;
  classifyPaused: boolean;
  renamePaused: boolean;
  maxFileSize: number;
  captureVideos: boolean;
  maxVideoSize: number;
  enabledVideoTypes: string[];
  videoCaptureByHost: Record<string, VideoCaptureHostConfig>;
  mediaStoragePath: string;
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  language: 'zh-CN',
  classifyConcurrency: DEFAULT_TASK_CONCURRENCY,
  renameConcurrency: DEFAULT_TASK_CONCURRENCY,
  classifyPaused: true,
  renamePaused: true,
  maxFileSize: 50 * 1024 * 1024,
  captureVideos: true,
  maxVideoSize: DEFAULT_MAX_VIDEO_SIZE,
  enabledVideoTypes: [...DEFAULT_ENABLED_VIDEO_TYPES],
  videoCaptureByHost: {},
  mediaStoragePath: '',
};

/**
 * Legacy scheduling fields that existed before per-task controls. They are
 * read once during migration and never persisted again.
 */
export interface LegacySchedulingConfig {
  classificationConcurrency?: number;
  classificationPaused?: boolean;
  mediaArchiveTargetPath?: string;
  mediaArchiveEnabled?: boolean;
  mediaArchiveIntervalMinutes?: number;
  mediaArchiveConcurrency?: number;
  /** Removed app-level vision target fields. */
  ollamaEndpoint?: string;
  visionModel?: string;
  ollamaMaxConcurrency?: number;
  /** Removed global video capture fields, replaced by per-domain entries. */
  videoCaptureMode?: VideoCaptureMode;
  videoCaptureModeByHost?: Record<string, VideoCaptureMode>;
  videoAssemblyFillGaps?: boolean;
  /** Removed per-host portrait rotation map (replaced by the manual viewer). */
  portraitRotateByHost?: Record<string, boolean>;
}

function normalizeConcurrency(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(MAX_TASK_CONCURRENCY, Math.max(MIN_TASK_CONCURRENCY, Math.floor(value)))
    : DEFAULT_TASK_CONCURRENCY;
}

function normalizeHost(rawHost: string): string {
  return rawHost
    .trim()
    .toLowerCase()
    .replace(/^\*?\./, '');
}

/**
 * Normalize a per-domain map. Invalid entries are dropped; a missing or
 * non-object value yields no domains, which means video capture stays off.
 */
export function normalizeVideoCaptureByHost(
  value: unknown
): Record<string, VideoCaptureHostConfig> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  const result: Record<string, VideoCaptureHostConfig> = {};
  for (const [rawHost, rawEntry] of Object.entries(value as Record<string, unknown>)) {
    if (Object.keys(result).length >= MAX_VIDEO_CAPTURE_HOSTS) break;
    if (typeof rawHost !== 'string') continue;
    const host = normalizeHost(rawHost);
    if (!host || host.length > 253) continue;
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
    const entry = rawEntry as Record<string, unknown>;
    if (
      typeof entry.mode !== 'string' ||
      !VIDEO_CAPTURE_MODES.has(entry.mode as VideoCaptureMode)
    ) {
      continue;
    }
    result[host] = { mode: entry.mode as VideoCaptureMode, fillGaps: entry.fillGaps === true };
  }
  return result;
}

function legacyHostsToEntries(
  legacy: unknown,
  fillGaps: boolean
): Record<string, VideoCaptureHostConfig> {
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return {};
  const result: Record<string, VideoCaptureHostConfig> = {};
  for (const [rawHost, rawMode] of Object.entries(legacy as Record<string, unknown>)) {
    const host = normalizeHost(String(rawHost));
    if (!host || host.length > 253) continue;
    if (typeof rawMode !== 'string' || !VIDEO_CAPTURE_MODES.has(rawMode as VideoCaptureMode)) {
      continue;
    }
    result[host] = { mode: rawMode as VideoCaptureMode, fillGaps };
  }
  return result;
}

function isLegacyDefaultHostMap(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const entries = Object.entries(record);
  const expected = Object.entries(LEGACY_DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST);
  if (entries.length !== expected.length) return false;
  return expected.every(([host, mode]) => record[host] === mode);
}

/**
 * Map legacy global scheduling settings onto the new per-task fields. The
 * caller must run this before merging defaults so a persisted `false` is not
 * shadowed by a default `true`.
 */
export function migrateLegacyScheduling<T extends Partial<AppConfig> & LegacySchedulingConfig>(
  config: T
): Partial<AppConfig> {
  const migrated: Partial<AppConfig> & LegacySchedulingConfig = { ...config };

  if (migrated.classifyPaused === undefined) {
    migrated.classifyPaused = migrated.classificationPaused;
  }
  if (migrated.renamePaused === undefined) {
    migrated.renamePaused = migrated.classificationPaused;
  }
  if (migrated.mediaStoragePath === undefined) {
    const legacyTarget =
      typeof migrated.mediaArchiveTargetPath === 'string'
        ? migrated.mediaArchiveTargetPath.trim()
        : '';
    migrated.mediaStoragePath = legacyTarget;
  }
  if (migrated.videoCaptureByHost === undefined) {
    const legacyFill = migrated.videoAssemblyFillGaps !== false;
    const untouchedDefaults =
      legacyFill &&
      (migrated.videoCaptureModeByHost === undefined ||
        isLegacyDefaultHostMap(migrated.videoCaptureModeByHost));
    migrated.videoCaptureByHost = untouchedDefaults
      ? {}
      : legacyHostsToEntries(migrated.videoCaptureModeByHost, legacyFill);
  }

  delete migrated.classificationConcurrency;
  delete migrated.classificationPaused;
  delete migrated.mediaArchiveTargetPath;
  delete migrated.mediaArchiveEnabled;
  delete migrated.mediaArchiveIntervalMinutes;
  delete migrated.mediaArchiveConcurrency;
  delete migrated.ollamaEndpoint;
  delete migrated.visionModel;
  delete migrated.ollamaMaxConcurrency;
  delete migrated.videoCaptureMode;
  delete migrated.videoCaptureModeByHost;
  delete migrated.videoAssemblyFillGaps;
  delete migrated.portraitRotateByHost;
  return migrated;
}

/**
 * Clamp and sanitize values loaded from disk or updated by the UI.
 */
export function normalizeAppConfig(config: AppConfig): AppConfig {
  const maxVideoSize = Number.isFinite(config.maxVideoSize)
    ? Math.min(
        MAX_VIDEO_SIZE_LIMIT,
        Math.max(MIN_VIDEO_SIZE_LIMIT, Math.floor(config.maxVideoSize))
      )
    : DEFAULT_MAX_VIDEO_SIZE;

  const allowedTypes = new Set(SUPPORTED_VIDEO_MIME_TYPES);
  const requestedTypes = Array.isArray(config.enabledVideoTypes)
    ? config.enabledVideoTypes.filter((type) => allowedTypes.has(type))
    : [];
  const enabledVideoTypes = [...new Set(requestedTypes)];

  return {
    ...config,
    classifyConcurrency: normalizeConcurrency(config.classifyConcurrency),
    renameConcurrency: normalizeConcurrency(config.renameConcurrency),
    classifyPaused: config.classifyPaused !== false,
    renamePaused: config.renamePaused !== false,
    captureVideos: config.captureVideos !== false,
    maxVideoSize,
    enabledVideoTypes:
      enabledVideoTypes.length > 0 ? enabledVideoTypes : [...DEFAULT_ENABLED_VIDEO_TYPES],
    videoCaptureByHost: normalizeVideoCaptureByHost(config.videoCaptureByHost),
    mediaStoragePath:
      typeof config.mediaStoragePath === 'string' ? config.mediaStoragePath.trim() : '',
  };
}
