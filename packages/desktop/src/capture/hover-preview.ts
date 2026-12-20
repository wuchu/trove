export interface HoverPreviewContent {
  url?: string;
  error?: boolean;
}

export function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const FALLBACK = `<div class="fallback" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 4.5 21 20H3L12 4.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 10v4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="17" r="1" fill="currentColor"/></svg></div>`;

/**
 * Minimal transparent document for the floating hover preview: one image, or
 * an error icon when the entry has no previewable source.
 */
export function buildHoverPreviewHtml(content: HoverPreviewContent): string {
  const useImage = !content.error && typeof content.url === 'string' && content.url.length > 0;
  const image = useImage
    ? `<img class="preview" src="${escapeAttribute(content.url ?? '')}" alt="" onerror="document.documentElement.classList.add('failed')" />`
    : '';
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src http: https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'" />
<style>
  html, body {
    margin: 0;
    height: 100%;
    background: transparent;
    overflow: hidden;
  }
  body {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .preview {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 8px;
    object-fit: contain;
  }
  .fallback {
    display: ${useImage ? 'none' : 'flex'};
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    border-radius: 8px;
    background: rgba(18, 18, 20, 0.78);
    color: #e0a63a;
  }
  .fallback svg {
    width: 28px;
    height: 28px;
  }
  html.failed .preview {
    display: none;
  }
  html.failed .fallback {
    display: flex;
  }
</style>
</head>
<body>
${image}
${FALLBACK}
</body>
</html>`;
}
