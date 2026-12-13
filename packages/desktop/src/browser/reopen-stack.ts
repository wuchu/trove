/**
 * In-memory stack of recently closed page tabs, used by "reopen closed tab".
 *
 * Nothing here is persisted: the browser session file owns restored tabs, and a
 * reopen list that survived an application exit would compete with it.
 */

export const REOPEN_STACK_MAX = 10;

export class ReopenStack {
  private readonly urls: string[] = [];

  constructor(private readonly maxEntries = REOPEN_STACK_MAX) {}

  /**
   * A tab whose URL is not a re-navigable web page (the start page, an agent
   * tab, a failed load) contributes nothing and is ignored.
   */
  push(url: string | null | undefined): void {
    if (!url) return;
    this.urls.push(url);
    while (this.urls.length > this.maxEntries) this.urls.shift();
  }

  pop(): string | null {
    return this.urls.pop() ?? null;
  }

  clear(): void {
    this.urls.length = 0;
  }

  get size(): number {
    return this.urls.length;
  }
}
