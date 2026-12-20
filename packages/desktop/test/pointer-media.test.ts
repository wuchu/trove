import { describe, expect, it } from 'vitest';
import { buildPointerMediaScript, pickPointerMedia } from '../src/capture/pointer-media';

describe('pickPointerMedia', () => {
  it('prefers element media over background images', () => {
    const candidate = pickPointerMedia({
      media: { url: 'https://example.com/photo.jpg', kind: 'img', width: 800, height: 600 },
      backgrounds: ['https://example.com/backdrop.jpg'],
    });
    expect(candidate).toMatchObject({
      url: 'https://example.com/photo.jpg',
      kind: 'img',
      width: 800,
      height: 600,
    });
  });

  it('falls back to the nearest background image', () => {
    const candidate = pickPointerMedia({
      media: null,
      backgrounds: ['', 'data:image/png;base64,AAAA', 'https://example.com/bg.jpg'],
    });
    expect(candidate).toMatchObject({
      url: 'data:image/png;base64,AAAA',
      kind: 'background',
    });
  });

  it('accepts blob sources for media elements', () => {
    const candidate = pickPointerMedia({
      media: { url: 'blob:https://example.com/abc', kind: 'video' },
    });
    expect(candidate?.kind).toBe('video');
  });

  it('rejects unsupported schemes', () => {
    expect(
      pickPointerMedia({
        media: { url: 'javascript:alert(1)', kind: 'img' },
        backgrounds: ['file:///etc/passwd', 'chrome://settings'],
      })
    ).toBeNull();
  });

  it('returns null when nothing resolves', () => {
    expect(pickPointerMedia(null)).toBeNull();
    expect(pickPointerMedia({ media: null, backgrounds: [] })).toBeNull();
  });
});

describe('buildPointerMediaScript', () => {
  it('embeds the click coordinates', () => {
    const script = buildPointerMediaScript(140, 260);
    expect(script).toContain('const X = 140;');
    expect(script).toContain('const Y = 260;');
    expect(script).toContain('elementFromPoint');
    expect(script).toContain('backgroundImage');
  });
});
