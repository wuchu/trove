/** Clipboard text ready for paste-and-go; empty or whitespace-only is nothing to submit. */
export function normalizePasteAndGo(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  return trimmed ? trimmed : null;
}
