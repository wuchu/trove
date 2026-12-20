// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fitHoverPreviewSize, hoverPreviewImageUrl } from '../src/capture/hover-preview';

const base = 'http://localhost:18766';

function entry(overrides: Record<string, unknown>) {
  return {
    id: 'e',
    status: 'saved',
    kind: 'image',
    at: '2026-12-14T10:00:00.000Z',
    sourceUrl: 'https://example.com/a.png',
    ...overrides,
  } as never;
}

describe('fitHoverPreviewSize', () => {
  it('scales a large image down to the maximum bounds', () => {
    expect(fitHoverPreviewSize(800, 600)).toEqual({ width: 420, height: 315 });
  });

  it('keeps the maximum width for very wide images and clamps the height', () => {
    expect(fitHoverPreviewSize(4000, 100)).toEqual({ width: 420, height: 100 });
  });

  it('applies the minimum box to small images', () => {
    const size = fitHoverPreviewSize(20, 20);
    expect(size).toEqual({ width: 140, height: 100 });
    expect(fitHoverPreviewSize(10, 800)).toEqual({ width: 140, height: 320 });
  });

  it('falls back to the error box when dimensions are unknown', () => {
    expect(fitHoverPreviewSize(undefined, 600)).toEqual({ width: 160, height: 120 });
    expect(fitHoverPreviewSize(0, 0)).toEqual({ width: 160, height: 120 });
  });
});

describe('hoverPreviewImageUrl', () => {
  it('uses the saved file for images', () => {
    expect(hoverPreviewImageUrl(entry({ hash: 'h1', mimeType: 'image/png' }), base)).toBe(
      `${base}/files/h1`
    );
  });

  it('uses the large thumbnail for saved videos', () => {
    expect(hoverPreviewImageUrl(entry({ hash: 'v1', mimeType: 'video/mp4' }), base)).toBe(
      `${base}/files/v1/thumbnail?size=large`
    );
  });

  it('uses the source for skipped images', () => {
    expect(
      hoverPreviewImageUrl(
        entry({
          status: 'skipped',
          reason: 'too-small',
          sourceUrl: 'https://example.com/tiny.png',
        }),
        base
      )
    ).toBe('https://example.com/tiny.png');
  });

  it('refuses blob sources and failed entries', () => {
    expect(
      hoverPreviewImageUrl(
        entry({
          status: 'skipped',
          reason: 'video-disabled',
          sourceUrl: 'blob:https://example.com/abc',
        }),
        base
      )
    ).toBeNull();
    expect(
      hoverPreviewImageUrl(
        entry({ status: 'failed', sourceUrl: 'https://example.com/x.png' }),
        base
      )
    ).toBeNull();
  });

  it('reuses the existing file for duplicates', () => {
    expect(
      hoverPreviewImageUrl(
        entry({
          status: 'skipped',
          reason: 'duplicate',
          duplicate: true,
          hash: 'd1',
          mimeType: 'image/png',
        }),
        base
      )
    ).toBe(`${base}/files/d1`);
  });
});
