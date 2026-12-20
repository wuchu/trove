import { execFile } from 'node:child_process';
import fs from 'node:fs';

const SECURITY = '/usr/bin/security';
const ITEM_NOT_FOUND = 44;
const READ_TIMEOUT_MS = 30_000;

export type KeychainFailureReason = 'unavailable' | 'not-found' | 'denied' | 'timeout' | 'failed';

export type KeychainReadResult =
  | { ok: true; password: string }
  | { ok: false; reason: KeychainFailureReason };

export interface InternetPasswordLookup {
  server: string;
  account: string;
  /** Test-only override; production reads the default keychain search list. */
  keychainPath?: string;
}

export function keychainAutofillAvailable(): boolean {
  return process.platform === 'darwin' && fs.existsSync(SECURITY);
}

/** Pure mapping so failure classification stays unit-testable. */
export function classifyKeychainError(error: {
  code?: number | string | null;
  killed?: boolean;
}): KeychainFailureReason {
  if (error.code === ITEM_NOT_FOUND) return 'not-found';
  if (error.code === 'ENOENT') return 'unavailable';
  if (error.killed || error.code === 'ETIMEDOUT') return 'timeout';
  if (typeof error.code === 'number' && error.code !== 0) return 'denied';
  return 'failed';
}

export function readInternetPassword(lookup: InternetPasswordLookup): Promise<KeychainReadResult> {
  if (!keychainAutofillAvailable()) {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }

  const args = ['find-internet-password', '-s', lookup.server, '-a', lookup.account, '-w'];
  if (lookup.keychainPath) args.push(lookup.keychainPath);

  return new Promise((resolve) => {
    execFile(SECURITY, args, { encoding: 'utf8', timeout: READ_TIMEOUT_MS }, (error, stdout) => {
      if (!error) {
        resolve({ ok: true, password: stdout.replace(/\r?\n$/, '') });
        return;
      }
      const classified = error as NodeJS.ErrnoException & { killed?: boolean };
      resolve({ ok: false, reason: classifyKeychainError(classified) });
    });
  });
}
