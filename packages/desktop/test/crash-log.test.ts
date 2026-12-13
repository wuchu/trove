import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { crashMarkerLine } from 'vfs';
import {
  configureCrashLog,
  ingestBackendLine,
  readRecentErrors,
  resetCrashLog,
  writeCrashLog,
} from '../src/diagnostics/crash-log';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trove-crash-log-'));
  resetCrashLog();
});

afterEach(() => {
  resetCrashLog();
  fs.rmSync(dir, { recursive: true, force: true });
});

function listLogFiles(): string[] {
  return fs
    .readdirSync(dir)
    .filter((name) => name.startsWith('errors-'))
    .sort();
}

describe('crash-log sink', () => {
  it('writes redacted JSONL records with the fixed field set', () => {
    configureCrashLog({ dir, profile: 'test', version: '0.4.0' });
    writeCrashLog({
      level: 'err',
      process: 'main',
      message: [
        'request failed',
        'Set-Cookie: sessionid=abc123',
        'see https://api.example.com/v1/media?token=t0k3n',
      ].join('\n'),
      stack: 'Error: boom\n    at fn (file.js:1:1)',
    });

    const file = path.join(dir, listLogFiles()[0]);
    const lines = fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line.trim());
    expect(lines).toHaveLength(1);

    const record = JSON.parse(lines[0]);
    expect(Object.keys(record).sort()).toEqual(
      ['level', 'message', 'process', 'profile', 'stack', 'ts', 'version'].sort()
    );
    expect(record.level).toBe('err');
    expect(record.process).toBe('main');
    expect(record.profile).toBe('test');
    expect(record.version).toBe('0.4.0');
    expect(record.message).toContain('Set-Cookie: [redacted]');
    expect(record.message).toContain('token=[redacted]');
    expect(record.message).not.toContain('abc123');
    expect(record.message).not.toContain('t0k3n');
  });

  it('rotates at the size cap, keeps the retention count, deletes the excess', () => {
    configureCrashLog({ dir, profile: 'test', version: '0.4.0', maxBytes: 260, keepFiles: 4 });
    const payload = 'a'.repeat(100);
    // Each JSONL line is ~190 bytes, so every second write crosses the cap
    // and rotates: writes 2/4/6/8 rotate, write 9 lands in a fresh file.
    for (let i = 0; i < 9; i += 1) {
      writeCrashLog({ level: 'err', process: 'main', message: `${i}-${payload}` });
    }

    const files = listLogFiles();
    expect(files).toHaveLength(4);
    const rotated = files.filter((name) => name.includes('.log.'));
    expect(rotated).toHaveLength(3);
    expect(rotated.every((name) => /\.log\.[1-3]$/.test(name))).toBe(true);

    // The oldest pair (writes 0 and 1) was dropped at the fourth rotation.
    const all = readRecentErrors(100);
    expect(all.map((record) => Number(record.message.split('-')[0])).sort((a, b) => a - b)).toEqual(
      [2, 3, 4, 5, 6, 7, 8]
    );
  });

  it('readRecentErrors returns the last N records newest-first across rotations', () => {
    configureCrashLog({ dir, profile: 'test', version: '0.4.0', maxBytes: 200, keepFiles: 4 });
    for (let i = 0; i < 12; i += 1) {
      writeCrashLog({ level: 'err', process: 'backend', message: `line-${i}` });
    }

    const recent = readRecentErrors(3);
    expect(recent).toHaveLength(3);
    expect(recent.map((record) => record.message)).toEqual(['line-11', 'line-10', 'line-9']);
    expect(recent.every((record) => record.process === 'backend')).toBe(true);

    const all = readRecentErrors(100);
    expect(all.length).toBeGreaterThanOrEqual(6);
    expect(all.length).toBeLessThanOrEqual(12);
    expect(all[0].message).toBe('line-11');
    expect(readRecentErrors(0)).toEqual([]);
  });

  it('readRecentErrors returns every record when no rotation happened', () => {
    configureCrashLog({ dir, profile: 'test', version: '0.4.0' });
    for (let i = 0; i < 12; i += 1) {
      writeCrashLog({ level: 'warn', process: 'main', message: `plain-${i}` });
    }
    const all = readRecentErrors(100);
    expect(all).toHaveLength(12);
    expect(all[0].message).toBe('plain-11');
  });

  it('is a no-op before configuration', () => {
    writeCrashLog({ level: 'err', process: 'main', message: 'ignored' });
    expect(listLogFiles()).toEqual([]);
    expect(readRecentErrors(10)).toEqual([]);
  });
});

describe('ingestBackendLine', () => {
  function records(): Array<Record<string, string>> {
    const file = path.join(dir, listLogFiles()[0]);
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));
  }

  it('persists stderr lines as redacted backend error records', () => {
    configureCrashLog({ dir, profile: 'test', version: '0.4.0' });
    ingestBackendLine('err', 'request failed Set-Cookie: sessionid=abc123');
    const [record] = records();
    expect(record.process).toBe('backend');
    expect(record.level).toBe('err');
    expect(record.message).toContain('Set-Cookie: [redacted]');
    expect(record.message).not.toContain('abc123');
  });

  it('parses TROVE_CRASH marker lines into fatal records', () => {
    configureCrashLog({ dir, profile: 'test', version: '0.4.0' });
    ingestBackendLine(
      'err',
      crashMarkerLine({
        process: 'app',
        version: '1.0.0',
        profile: 'development',
        message: 'uncaughtException: boom',
        stack: 'Error: boom\n    at fn (file.js:1:1)',
        ts: '2026-12-12T00:00:00.000Z',
      })
    );
    const [record] = records();
    expect(record.process).toBe('backend');
    expect(record.level).toBe('fatal');
    expect(record.message).toContain('app crash');
    expect(record.message).toContain('boom');
    expect(record.stack).toContain('at fn');
  });

  it('ignores ordinary stdout lines', () => {
    configureCrashLog({ dir, profile: 'test', version: '0.4.0' });
    ingestBackendLine('out', 'routine progress');
    expect(listLogFiles()).toEqual([]);
  });
});
