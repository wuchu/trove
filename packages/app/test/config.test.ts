import { describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  DEFAULT_APP_CONFIG,
  DEFAULT_TASK_CONCURRENCY,
  LEGACY_DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST,
  MAX_TASK_CONCURRENCY,
  migrateLegacyScheduling,
  normalizeAppConfig,
  normalizeVideoCaptureByHost,
  type AppConfig,
} from '../src/types';
import { ConfigStore } from '../src/config-store';

function configWith(overrides: Partial<AppConfig>): AppConfig {
  return { ...DEFAULT_APP_CONFIG, ...overrides };
}

describe('media storage configuration', () => {
  it('defaults to the workspace blob root', () => {
    expect(DEFAULT_APP_CONFIG.mediaStoragePath).toBe('');
  });

  it('fills the field when loading a legacy configuration', () => {
    const legacy = { ...DEFAULT_APP_CONFIG } as Partial<AppConfig>;
    delete legacy.mediaStoragePath;

    const normalized = normalizeAppConfig(legacy as AppConfig);

    expect(normalized.mediaStoragePath).toBe('');
  });

  it('trims the path', () => {
    const normalized = normalizeAppConfig(configWith({ mediaStoragePath: '  /Volumes/media  ' }));

    expect(normalized.mediaStoragePath).toBe('/Volumes/media');
  });

  it('migrates a legacy archive target into the media storage path', () => {
    const migrated = migrateLegacyScheduling({
      mediaArchiveTargetPath: '  /Volumes/archive  ',
      mediaArchiveEnabled: true,
      mediaArchiveIntervalMinutes: 15,
      mediaArchiveConcurrency: 4,
    });

    expect(migrated.mediaStoragePath).toBe('/Volumes/archive');
    expect('mediaArchiveTargetPath' in migrated).toBe(false);
    expect('mediaArchiveEnabled' in migrated).toBe(false);
    expect('mediaArchiveIntervalMinutes' in migrated).toBe(false);
    expect('mediaArchiveConcurrency' in migrated).toBe(false);
  });

  it('prefers an explicit media storage path over the legacy target', () => {
    const migrated = migrateLegacyScheduling({
      mediaArchiveTargetPath: '/Volumes/old',
      mediaStoragePath: '/Volumes/new',
    });

    expect(migrated.mediaStoragePath).toBe('/Volumes/new');
  });
});

describe('task concurrency configuration', () => {
  it('defaults each concurrency to one and both AI task types to paused', () => {
    expect(DEFAULT_APP_CONFIG.classifyConcurrency).toBe(DEFAULT_TASK_CONCURRENCY);
    expect(DEFAULT_APP_CONFIG.renameConcurrency).toBe(DEFAULT_TASK_CONCURRENCY);
    expect(DEFAULT_APP_CONFIG.classifyPaused).toBe(true);
    expect(DEFAULT_APP_CONFIG.renamePaused).toBe(true);
  });

  it('clamps per-task concurrency into the supported range', () => {
    const normalized = normalizeAppConfig(
      configWith({
        classifyConcurrency: 99,
        renameConcurrency: 3.9,
      })
    );

    expect(normalized.classifyConcurrency).toBe(MAX_TASK_CONCURRENCY);
    expect(normalized.renameConcurrency).toBe(3);
  });

  it('migrates legacy global scheduling fields', () => {
    const migrated = migrateLegacyScheduling({
      classificationConcurrency: 4,
      classificationPaused: false,
    });

    expect(migrated.classifyPaused).toBe(false);
    expect(migrated.renamePaused).toBe(false);
    expect('ollamaMaxConcurrency' in migrated).toBe(false);
    expect('classificationConcurrency' in migrated).toBe(false);
    expect('classificationPaused' in migrated).toBe(false);
  });

  it('prefers new fields over legacy fields', () => {
    const migrated = migrateLegacyScheduling({
      classificationPaused: true,
      classifyPaused: false,
      renamePaused: false,
    });

    expect(migrated.classifyPaused).toBe(false);
    expect(migrated.renamePaused).toBe(false);
  });

  it('does not let defaults shadow a legacy running state', () => {
    const migrated = migrateLegacyScheduling({ classificationPaused: false });
    const normalized = normalizeAppConfig({
      ...DEFAULT_APP_CONFIG,
      ...migrated,
    } as AppConfig);

    expect(normalized.classifyPaused).toBe(false);
    expect(normalized.renamePaused).toBe(false);
  });

  it('loads a legacy config.json and drops removed vision target fields', () => {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'app-config-migration-'));
    try {
      fs.writeFileSync(
        path.join(workspace, 'config.json'),
        JSON.stringify({
          ollamaEndpoint: 'http://localhost:11434',
          visionModel: 'llava:7b',
          ollamaMaxConcurrency: 4,
          classificationConcurrency: 4,
          classificationPaused: false,
        })
      );

      const store = new ConfigStore(workspace);
      const loaded = store.load();

      expect(loaded.classifyPaused).toBe(false);
      expect(loaded.renamePaused).toBe(false);
      expect('ollamaEndpoint' in loaded).toBe(false);
      expect('visionModel' in loaded).toBe(false);
      expect('ollamaMaxConcurrency' in loaded).toBe(false);

      store.update({ language: 'en-US' });
      const persisted = JSON.parse(
        fs.readFileSync(path.join(workspace, 'config.json'), 'utf-8')
      ) as Record<string, unknown>;
      expect(persisted.ollamaEndpoint).toBeUndefined();
      expect(persisted.visionModel).toBeUndefined();
      expect(persisted.ollamaMaxConcurrency).toBeUndefined();
      expect(persisted.classificationConcurrency).toBeUndefined();
      expect(persisted.classificationPaused).toBeUndefined();
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  });
});

describe('portrait rotation legacy key', () => {
  it('is absent from the current config shape', () => {
    expect('portraitRotateByHost' in DEFAULT_APP_CONFIG).toBe(false);
    expect('portraitRotateByHost' in normalizeAppConfig(configWith({}))).toBe(false);
  });

  it('is tolerated and dropped when loading an older config file', () => {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'app-config-rotate-legacy-'));
    try {
      fs.writeFileSync(
        path.join(workspace, 'config.json'),
        JSON.stringify({ ...DEFAULT_APP_CONFIG, portraitRotateByHost: { 'douyin.com': true } })
      );
      const store = new ConfigStore(workspace);
      const loaded = store.load();
      expect('portraitRotateByHost' in loaded).toBe(false);

      store.update({ language: 'en-US' });
      const persisted = JSON.parse(
        fs.readFileSync(path.join(workspace, 'config.json'), 'utf-8')
      ) as Record<string, unknown>;
      expect(persisted.portraitRotateByHost).toBeUndefined();
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  });
});

describe('video capture mode configuration', () => {
  it('captures no video until a domain is configured', () => {
    expect(DEFAULT_APP_CONFIG.videoCaptureByHost).toEqual({});
    expect(DEFAULT_APP_CONFIG.captureVideos).toBe(true);
  });

  it('normalizes per-domain entries and drops invalid ones', () => {
    const normalized = normalizeVideoCaptureByHost({
      '*.Example.COM': { mode: 'buffer-only', fillGaps: true },
      '.douyin.com': { mode: 're-download' },
      invalid: { mode: 'sometimes', fillGaps: true },
      malformed: 'buffer-only',
      '': { mode: 'buffer-only', fillGaps: true },
    });

    expect(normalized).toEqual({
      'example.com': { mode: 'buffer-only', fillGaps: true },
      'douyin.com': { mode: 're-download', fillGaps: false },
    });
  });

  it('treats a missing or non-object map as no configured domains', () => {
    expect(normalizeVideoCaptureByHost(null)).toEqual({});
    expect(normalizeVideoCaptureByHost('douyin.com')).toEqual({});
    expect(normalizeVideoCaptureByHost({})).toEqual({});
  });

  it('drops the untouched legacy defaults so video starts off', () => {
    const migrated = migrateLegacyScheduling({
      videoCaptureModeByHost: { ...LEGACY_DEFAULT_VIDEO_CAPTURE_MODE_BY_HOST },
      videoAssemblyFillGaps: true,
    });

    expect(migrated.videoCaptureByHost).toEqual({});
    expect('videoCaptureModeByHost' in migrated).toBe(false);
    expect('videoAssemblyFillGaps' in migrated).toBe(false);
  });

  it('keeps a legacy map the user edited and carries the legacy gap-fill choice', () => {
    const migrated = migrateLegacyScheduling({
      videoCaptureModeByHost: { 'example.com': 'buffer-only' },
      videoAssemblyFillGaps: false,
    });

    expect(migrated.videoCaptureByHost).toEqual({
      'example.com': { mode: 'buffer-only', fillGaps: false },
    });
  });

  it('prefers an explicit per-domain map over legacy fields', () => {
    const migrated = migrateLegacyScheduling({
      videoCaptureByHost: { 'example.com': { mode: 're-download', fillGaps: true } },
      videoCaptureModeByHost: { 'legacy.com': 'buffer-only' },
      videoAssemblyFillGaps: false,
    });

    expect(migrated.videoCaptureByHost).toEqual({
      'example.com': { mode: 're-download', fillGaps: true },
    });
  });

  it('loads a legacy config.json and persists only the per-domain shape', () => {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'app-config-video-'));
    try {
      fs.writeFileSync(
        path.join(workspace, 'config.json'),
        JSON.stringify({
          videoCaptureModeByHost: { 'example.com': 'buffer-only' },
          videoAssemblyFillGaps: false,
        })
      );

      const store = new ConfigStore(workspace);
      const loaded = store.load();

      expect(loaded.videoCaptureByHost).toEqual({
        'example.com': { mode: 'buffer-only', fillGaps: false },
      });

      store.update({ language: 'en-US' });
      const persisted = JSON.parse(
        fs.readFileSync(path.join(workspace, 'config.json'), 'utf-8')
      ) as Record<string, unknown>;
      expect(persisted.videoCaptureModeByHost).toBeUndefined();
      expect(persisted.videoAssemblyFillGaps).toBeUndefined();
      expect(persisted.videoCaptureByHost).toEqual({
        'example.com': { mode: 'buffer-only', fillGaps: false },
      });
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  });
});
