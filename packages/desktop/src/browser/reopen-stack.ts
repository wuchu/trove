import type { BrowserSessionEntry } from './session-store';

/**
 * In-memory stack of recently closed user-owned tabs, used by "reopen closed
 * tab". Entries keep the tab kind so an internal page reopens as an internal
 * tab. Nothing here is persisted: the browser session file owns restored tabs.
 */

export const REOPEN_STACK_MAX = 10;

export type ReopenEntry = BrowserSessionEntry;

export class ReopenStack {
  private readonly entries: ReopenEntry[] = [];

  constructor(private readonly maxEntries = REOPEN_STACK_MAX) {}

  /**
   * A tab without a re-navigable target (an agent tab, a failed load) is
   * ignored.
   */
  push(entry: ReopenEntry | null | undefined): void {
    if (!entry || !entry.url) return;
    this.entries.push(entry);
    while (this.entries.length > this.maxEntries) this.entries.shift();
  }

  pop(): ReopenEntry | null {
    return this.entries.pop() ?? null;
  }

  clear(): void {
    this.entries.length = 0;
  }

  get size(): number {
    return this.entries.length;
  }
}
