import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebContents } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureCrashLog, readRecentErrors, resetCrashLog } from '../src/diagnostics/crash-log';
import { wireContentsUnresponsive, wireRendererGone } from '../src/diagnostics/renderer-recovery';

interface FakeEmitter {
  on(event: string, listener: (...args: never[]) => void): void;
  emit(event: string, ...args: unknown[]): void;
}

function fakeEmitter(): FakeEmitter {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  return {
    on: (event, listener) => handlers.set(event, listener as (...a: unknown[]) => void),
    emit: (event, ...args) => handlers.get(event)?.(...args),
  };
}

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trove-renderer-recovery-'));
  resetCrashLog();
  configureCrashLog({ dir, profile: 'test', version: '0.4.0' });
});

afterEach(() => {
  resetCrashLog();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('wireRendererGone', () => {
  it('logs and reloads for crash reasons', () => {
    const contents = fakeEmitter();
    const reload = vi.fn();
    wireRendererGone(contents as unknown as WebContents, {
      process: 'renderer',
      subject: 'chrome view',
      reload,
    });

    contents.emit('render-process-gone', null, { reason: 'crashed', exitCode: -9 });

    expect(reload).toHaveBeenCalledTimes(1);
    const records = readRecentErrors(10);
    expect(records).toHaveLength(1);
    expect(records[0].process).toBe('renderer');
    expect(records[0].level).toBe('err');
    expect(records[0].message).toContain('chrome view renderer gone');
    expect(records[0].message).toContain('reason crashed');
    expect(records[0].message).toContain('exitCode -9');
  });

  it('ignores clean-exit', () => {
    const contents = fakeEmitter();
    const reload = vi.fn();
    wireRendererGone(contents as unknown as WebContents, {
      process: 'renderer',
      subject: 'chrome view',
      reload,
    });

    contents.emit('render-process-gone', null, { reason: 'clean-exit', exitCode: 0 });

    expect(reload).not.toHaveBeenCalled();
    expect(readRecentErrors(10)).toHaveLength(0);
  });

  it('logs without reloading when no hook is given', () => {
    const contents = fakeEmitter();
    wireRendererGone(contents as unknown as WebContents, {
      process: 'renderer',
      subject: 'tab 7',
    });

    contents.emit('render-process-gone', null, { reason: 'oom', exitCode: 0 });

    expect(readRecentErrors(10).map((r) => r.message)).toEqual([
      expect.stringContaining('tab 7 renderer gone (reason oom, exitCode 0)'),
    ]);
  });
});

describe('wireContentsUnresponsive', () => {
  it('logs a warn record and takes no recovery action', () => {
    const contents = fakeEmitter();
    wireContentsUnresponsive(contents as unknown as WebContents, 'chrome view');

    contents.emit('unresponsive');

    const records = readRecentErrors(10);
    expect(records).toHaveLength(1);
    expect(records[0].level).toBe('warn');
    expect(records[0].process).toBe('renderer');
    expect(records[0].message).toBe('chrome view renderer unresponsive');
  });
});
