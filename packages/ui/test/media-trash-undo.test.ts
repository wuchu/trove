import { describe, expect, it, vi } from 'vitest';
import { restoreTrashedHashes } from '../src/console/media/trash-undo';

describe('restoreTrashedHashes', () => {
  it('restores every hash when all calls succeed', async () => {
    const restore = vi.fn(async (_hash: string) => true);
    const result = await restoreTrashedHashes(['a', 'b'], restore);

    expect(restore.mock.calls.map(([hash]) => hash).sort()).toEqual(['a', 'b']);
    expect(result.restored.sort()).toEqual(['a', 'b']);
    expect(result.failed).toEqual([]);
  });

  it('reports rejected and unsuccessful restores as failures', async () => {
    const restore = vi.fn(async (hash: string) => {
      if (hash === 'boom') throw new Error('backend down');
      return hash !== 'rejected';
    });
    const result = await restoreTrashedHashes(['kept', 'rejected', 'boom'], restore);

    expect(result.restored).toEqual(['kept']);
    expect(result.failed.sort()).toEqual(['boom', 'rejected']);
  });

  it('deduplicates repeated and empty hashes', async () => {
    const restore = vi.fn(async (_hash: string) => true);
    await restoreTrashedHashes(['a', 'a', '', 'b'], restore);

    expect(restore).toHaveBeenCalledTimes(2);
  });

  it('keeps concurrency at or below the limit', async () => {
    let active = 0;
    let peak = 0;
    const restore = vi.fn(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return true;
    });

    await restoreTrashedHashes(['a', 'b', 'c', 'd', 'e'], restore, 2);

    expect(peak).toBeLessThanOrEqual(2);
  });
});
