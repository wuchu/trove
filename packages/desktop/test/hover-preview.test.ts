import { describe, expect, it } from 'vitest';
import { buildHoverPreviewHtml, escapeAttribute } from '../src/capture/hover-preview';

describe('buildHoverPreviewHtml', () => {
  it('renders one image with an escaped source', () => {
    const html = buildHoverPreviewHtml({ url: 'https://example.com/a.png?x=1&y="2"' });
    expect(html).toContain('src="https://example.com/a.png?x=1&amp;y=&quot;2&quot;"');
    expect(html).toContain('object-fit: contain');
    expect(html).toContain("default-src 'none'");
    expect(html).not.toContain('class="fallback" aria-hidden="true"></div>');
  });

  it('shows the error icon without an image in error mode', () => {
    const html = buildHoverPreviewHtml({ error: true });
    expect(html).not.toContain('<img');
    expect(html).toContain('fallback');
    expect(html).toContain('<svg');
  });

  it('escapes attribute characters', () => {
    expect(escapeAttribute('<a & "b">')).toBe('&lt;a &amp; &quot;b&quot;&gt;');
  });
});
