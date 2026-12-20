import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  classifyKeychainError,
  keychainAutofillAvailable,
  readInternetPassword,
} from '../src/credentials/keychain';

describe('classifyKeychainError', () => {
  it('maps exit 44 to not-found', () => {
    expect(classifyKeychainError({ code: 44 })).toBe('not-found');
  });

  it('maps a missing security binary to unavailable', () => {
    expect(classifyKeychainError({ code: 'ENOENT' })).toBe('unavailable');
  });

  it('maps a killed process to timeout', () => {
    expect(classifyKeychainError({ code: null, killed: true })).toBe('timeout');
  });

  it('maps other non-zero exits to denied', () => {
    expect(classifyKeychainError({ code: 128 })).toBe('denied');
  });
});

describe('keychainAutofillAvailable', () => {
  it('reports whether the platform can read the Keychain', () => {
    expect(keychainAutofillAvailable()).toBe(process.platform === 'darwin');
  });
});

const SECURITY = '/usr/bin/security';
const canRun = process.platform === 'darwin' && fs.existsSync(SECURITY);

describe.skipIf(!canRun)('readInternetPassword (temporary keychain)', () => {
  let dir = '';
  let keychainPath = '';

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trove-keychain-'));
    keychainPath = path.join(dir, 'test.keychain-db');
    execFileSync(SECURITY, ['create-keychain', '-p', 'trove-test', keychainPath]);
    execFileSync(SECURITY, ['unlock-keychain', '-p', 'trove-test', keychainPath]);
    execFileSync(SECURITY, [
      'add-internet-password',
      '-a',
      'alice',
      '-s',
      'example.com',
      '-w',
      'secret-value',
      '-U',
      keychainPath,
    ]);
  });

  afterEach(() => {
    try {
      execFileSync(SECURITY, ['delete-keychain', keychainPath]);
    } catch {
      // Keychain already removed; nothing to clean up.
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reads an item from the given keychain', async () => {
    const result = await readInternetPassword({
      server: 'example.com',
      account: 'alice',
      keychainPath,
    });
    expect(result).toEqual({ ok: true, password: 'secret-value' });
  });

  it('reports not-found for an unknown account', async () => {
    const result = await readInternetPassword({
      server: 'example.com',
      account: 'bob',
      keychainPath,
    });
    expect(result).toEqual({ ok: false, reason: 'not-found' });
  });
});
