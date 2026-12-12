import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  crashMarkerLine,
  installCrashReporting,
  parseCrashMarker,
  readPackageVersion,
} from '../src/crash-report';

const PKG_ROOT = path.resolve(__dirname, '..');

describe('TROVE_CRASH marker line', () => {
  it('round-trips through the parser', () => {
    const line = crashMarkerLine({
      process: 'app',
      version: '1.0.0',
      profile: 'test',
      message: 'uncaughtException: boom',
      stack: 'Error: boom\n    at fn (file.js:1:1)',
      ts: '2026-12-12T00:00:00.000Z',
    });
    expect(line.startsWith('TROVE_CRASH ')).toBe(true);
    const parsed = parseCrashMarker(line);
    expect(parsed).not.toBeNull();
    expect(parsed?.process).toBe('app');
    expect(parsed?.version).toBe('1.0.0');
    expect(parsed?.profile).toBe('test');
    expect(parsed?.stack).toContain('at fn');
  });

  it('parses a marker embedded in a noisy stderr chunk', () => {
    const parsed = parseCrashMarker(
      `[backend:err] TROVE_CRASH {"process":"vfs","version":"1.0.0","profile":"test","message":"x","ts":"2026-01-01T00:00:00.000Z"}`
    );
    expect(parsed?.process).toBe('vfs');
    expect(parsed?.message).toBe('x');
  });

  it('returns null for ordinary lines and malformed payloads', () => {
    expect(parseCrashMarker('plain log line')).toBeNull();
    expect(parseCrashMarker('TROVE_CRASH not-json')).toBeNull();
    expect(parseCrashMarker('TROVE_CRASH {"message":"missing process"}')).toBeNull();
  });
});

function fakeEmitter() {
  const handlers = new Map<string, (error: unknown) => void>();
  return {
    emitter: {
      on: (event: 'uncaughtException' | 'unhandledRejection', listener: (e: unknown) => void) =>
        handlers.set(event, listener),
    },
    fire: (event: 'uncaughtException' | 'unhandledRejection', error: unknown) =>
      handlers.get(event)?.(error),
  };
}

describe('installCrashReporting', () => {
  it('prints one marker line and exits non-zero on an uncaught exception', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exit = vi.fn();
    const { emitter, fire } = fakeEmitter();
    installCrashReporting({ processName: 'app', version: '1.2.3', profile: 'test', exit, emitter });

    fire('uncaughtException', new Error('kaboom'));

    expect(exit).toHaveBeenCalledWith(1);
    expect(errors).toHaveBeenCalledTimes(1);
    const line = errors.mock.calls[0][0] as string;
    const parsed = parseCrashMarker(line);
    expect(parsed?.process).toBe('app');
    expect(parsed?.version).toBe('1.2.3');
    expect(parsed?.profile).toBe('test');
    expect(parsed?.message).toContain('kaboom');
    errors.mockRestore();
  });

  it('reports unhandled rejections with the same contract', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exit = vi.fn();
    const { emitter, fire } = fakeEmitter();
    installCrashReporting({ processName: 'vfs', version: '9.9.9', profile: 'dev', exit, emitter });

    fire('unhandledRejection', new Error('nope'));

    expect(exit).toHaveBeenCalledWith(1);
    const parsed = parseCrashMarker(errors.mock.calls[0][0] as string);
    expect(parsed?.message).toContain('unhandledRejection: nope');
    errors.mockRestore();
  });
});

describe('readPackageVersion', () => {
  it('reads the package version and falls back to unknown', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(readPackageVersion(PKG_ROOT)).toBe(pkg.version);
    expect(readPackageVersion(path.join(PKG_ROOT, 'no-such-dir'))).toBe('unknown');
  });
});
