/**
 * Title resolution for a browser tab, independent of Electron so the precedence
 * rules are testable. The renderer derives its own identity visuals from the
 * published URL; this module only decides what text the tab is labelled with.
 */

/** Host without a `www.` prefix, or null when the URL has no usable hostname. */
export function tabHostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (!host) return null;
    return host.startsWith('www.') ? host.slice(4) : host;
  } catch {
    return null;
  }
}

/**
 * A page without a document title is still identifiable by its host, so the
 * strip avoids claiming "new tab" for a page that has clearly navigated.
 */
export function resolveTabTitle(
  documentTitle: string,
  url: string | null | undefined,
  newTabLabel: string
): string {
  const title = documentTitle.trim();
  if (title) return title;
  return tabHostOf(url) ?? newTabLabel;
}
