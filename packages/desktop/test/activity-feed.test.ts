import { describe, expect, it } from 'vitest';
import {
  applyCaptureEvent,
  eventOutcome,
  MAX_ACTIVITY_ENTRIES,
} from '../src/capture/activity-feed';
import type { CaptureActivityEntry } from '../src/capture/types';

function feed(): CaptureActivityEntry[] {
  return [];
}

describe('eventOutcome', () => {
  it('maps saved, duplicate, skipped, failed, and processing kinds', () => {
    expect(eventOutcome('image-saved')).toBe('saved');
    expect(eventOutcome('video-muxed')).toBe('saved');
    expect(eventOutcome('image-duplicate')).toBe('skipped');
    expect(eventOutcome('video-skipped')).toBe('skipped');
    expect(eventOutcome('video-gap-skipped')).toBe('skipped');
    expect(eventOutcome('video-incomplete')).toBe('skipped');
    expect(eventOutcome('image-failed')).toBe('failed');
    expect(eventOutcome('capture-error')).toBe('failed');
    expect(eventOutcome('video-candidate')).toBe('processing');
    expect(eventOutcome('video-muxing')).toBe('processing');
    expect(eventOutcome('session-started')).toBeNull();
  });
});

describe('applyCaptureEvent', () => {
  it('records a saved image newest first', () => {
    let entries = feed();
    entries = applyCaptureEvent(entries, {
      kind: 'image-saved',
      url: 'https://example.com/a.jpg',
      size: 1024,
      mimeType: 'image/jpeg',
      pageUrl: 'https://example.com',
      at: '2026-12-14T10:00:00.000Z',
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      status: 'saved',
      kind: 'image',
      sourceUrl: 'https://example.com/a.jpg',
      size: 1024,
      pageUrl: 'https://example.com',
    });
  });

  it('folds duplicates into skipped with the duplicate reason', () => {
    const entries = applyCaptureEvent(feed(), {
      kind: 'video-duplicate',
      url: 'https://example.com/v.mp4',
      hash: 'abc',
      at: '2026-12-14T10:00:00.000Z',
    });
    expect(entries[0]).toMatchObject({
      status: 'skipped',
      reason: 'duplicate',
      duplicate: true,
      kind: 'video',
    });
  });

  it('keeps the skip reason', () => {
    const entries = applyCaptureEvent(feed(), {
      kind: 'video-skipped',
      url: 'https://example.com/v.mp4',
      reason: 'video-disabled',
      at: '2026-12-14T10:00:00.000Z',
    });
    expect(entries[0]).toMatchObject({ status: 'skipped', reason: 'video-disabled' });
  });

  it('updates a processing entry when the final outcome arrives', () => {
    let entries = applyCaptureEvent(feed(), {
      kind: 'video-candidate',
      url: 'https://example.com/v.mp4',
      mimeType: 'video/mp4',
      at: '2026-12-14T10:00:00.000Z',
    });
    expect(entries[0].status).toBe('processing');

    entries = applyCaptureEvent(entries, {
      kind: 'video-saved',
      url: 'https://example.com/v.mp4',
      hash: 'hash',
      size: 2048,
      at: '2026-12-14T10:00:05.000Z',
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      status: 'saved',
      hash: 'hash',
      size: 2048,
      mimeType: 'video/mp4',
    });
  });

  it('never downgrades a settled entry back to processing', () => {
    let entries = applyCaptureEvent(feed(), {
      kind: 'video-saved',
      url: 'https://example.com/v.mp4',
      at: '2026-12-14T10:00:00.000Z',
    });
    entries = applyCaptureEvent(entries, {
      kind: 'video-candidate',
      url: 'https://example.com/v.mp4',
      at: '2026-12-14T10:00:01.000Z',
    });
    expect(entries[0].status).toBe('saved');
  });

  it('ignores session and unknown events', () => {
    let entries = feed();
    entries = applyCaptureEvent(entries, { kind: 'session-started', at: 'now' });
    entries = applyCaptureEvent(entries, { kind: 'mystery', url: 'https://example.com' });
    expect(entries).toHaveLength(0);
  });

  it('bounds the feed to the newest entries', () => {
    let entries = feed();
    for (let index = 0; index < MAX_ACTIVITY_ENTRIES + 5; index += 1) {
      entries = applyCaptureEvent(entries, {
        kind: 'image-saved',
        url: `https://example.com/${index}.jpg`,
        at: `2026-12-14T10:00:${String(index).padStart(2, '0')}.000Z`,
      });
    }
    expect(entries).toHaveLength(MAX_ACTIVITY_ENTRIES);
    expect(entries[0].sourceUrl).toBe(`https://example.com/${MAX_ACTIVITY_ENTRIES + 4}.jpg`);
    expect(entries.at(-1)?.sourceUrl).toBe('https://example.com/5.jpg');
  });
});
