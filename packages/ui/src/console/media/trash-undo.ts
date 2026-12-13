export interface UndoRestoreResult {
  restored: string[];
  failed: string[];
}

/**
 * Restores trashed hashes with bounded concurrency.
 * Duplicate and empty hashes are ignored so a retried undo cannot double-call.
 */
export async function restoreTrashedHashes(
  hashes: string[],
  restore: (hash: string) => Promise<boolean>,
  limit = 4
): Promise<UndoRestoreResult> {
  const unique = [...new Set(hashes)].filter((hash) => hash.length > 0);
  const restored: string[] = [];
  const failed: string[] = [];
  let index = 0;

  const runners = Array.from({ length: Math.min(limit, unique.length) }, async () => {
    while (index < unique.length) {
      const hash = unique[index];
      index += 1;
      try {
        if (await restore(hash)) restored.push(hash);
        else failed.push(hash);
      } catch {
        // A rejected restore is the same as a failed one; the count is reported.
        failed.push(hash);
      }
    }
  });
  await Promise.all(runners);
  return { restored, failed };
}
