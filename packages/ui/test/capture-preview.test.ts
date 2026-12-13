import { describe, expect, it } from 'vitest';
import {
  captureFileUrl,
  captureThumbnailUrl,
  formatBytes,
  initialCandidatePreview,
  isContextBoundSource,
  isDirectPreviewSource,
  mediaKind,
  reduceCandidatePreview,
} from '../src/capture/preview';

const HASH = '0123456789abcdef';

describe('captureThumbnailUrl', () => {
  it('builds a small thumbnail URL against the media base', () => {
    expect(captureThumbnailUrl(HASH, 'small')).toBe(
      'http://localhost:18766/files/0123456789abcdef/thumbnail?size=small'
    );
  });

  it('honours an explicit base and trims trailing slashes', () => {
    expect(captureThumbnailUrl(HASH, 'medium', 'http://127.0.0.1:19999//')).toBe(
      'http://127.0.0.1:19999/files/0123456789abcdef/thumbnail?size=medium'
    );
  });

  it('builds raw file URLs for large previews', () => {
    expect(captureFileUrl(HASH, 'http://127.0.0.1:19999')).toBe(
      'http://127.0.0.1:19999/files/0123456789abcdef'
    );
  });
});

describe('formatBytes', () => {
  it('formats byte sizes compactly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});

describe('mediaKind', () => {
  it('classifies captured mime types', () => {
    expect(mediaKind('image/png')).toBe('image');
    expect(mediaKind('video/mp4')).toBe('video');
    expect(mediaKind('application/octet-stream')).toBe('file');
    expect(mediaKind(undefined)).toBe('file');
  });
});

describe('candidate preview state', () => {
  it('treats data URLs as immediately ready', () => {
    expect(initialCandidatePreview('data:image/png;base64,AAAA')).toEqual({
      status: 'ready',
      dataUrl: 'data:image/png;base64,AAAA',
    });
    expect(initialCandidatePreview('https://cdn.test/a.png')).toEqual({ status: 'idle' });
  });

  it('moves idle to loading to ready', () => {
    const loading = reduceCandidatePreview({ status: 'idle' }, { type: 'load' });
    expect(loading).toEqual({ status: 'loading' });
    expect(
      reduceCandidatePreview(loading, { type: 'ready', dataUrl: 'data:image/png;base64,AA' })
    ).toEqual({
      status: 'ready',
      dataUrl: 'data:image/png;base64,AA',
    });
  });

  it('falls back on failure and keeps ready results', () => {
    expect(reduceCandidatePreview({ status: 'loading' }, { type: 'fallback' })).toEqual({
      status: 'fallback',
    });
    expect(
      reduceCandidatePreview(
        { status: 'ready', dataUrl: 'data:image/png;base64,AA' },
        { type: 'load' }
      )
    ).toEqual({ status: 'ready', dataUrl: 'data:image/png;base64,AA' });
  });

  it('routes data and blob sources separately from fetchable ones', () => {
    expect(isDirectPreviewSource('data:image/png;base64,AAAA')).toBe(true);
    expect(isDirectPreviewSource('https://cdn.test/a.png')).toBe(false);
    expect(isContextBoundSource('blob:https://page.test/abc')).toBe(true);
    expect(isContextBoundSource('https://cdn.test/a.png')).toBe(false);
  });
});
