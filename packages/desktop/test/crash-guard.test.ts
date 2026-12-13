import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCrashGuard, firstStackFrames } from '../src/diagnostics/crash-guard';

function errorAt(message: string, frame: string): Error {
  const error = new Error(message);
  error.stack = `Error: ${message}\n    at ${frame}`;
  return error;
}

function makeGuard() {
  const record = vi.fn();
  const notify = vi.fn();
  const requestExit = vi.fn();
  const guard = createCrashGuard({
    record,
    notify,
    requestExit,
    logPath: () => '/userData/logs/errors-20261212.log',
  });
  return { guard, record, notify, requestExit };
}

describe('crash guard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('logs a runtime rejection and keeps the process (no exit)', () => {
    const { guard, record, requestExit } = makeGuard();
    guard.unhandledRejection(errorAt('nope', 'rejection-site.js:3'));

    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('unhandled rejection: nope'),
        fatal: false,
      })
    );
    expect(requestExit).not.toHaveBeenCalled();
  });

  it('records a startup-phase exception and schedules exit without the fuse flag', () => {
    const { guard, record, requestExit } = makeGuard();
    guard.uncaughtException(errorAt('boot fail', 'startup.js:1'), 'startup');

    expect(record).toHaveBeenCalledWith(expect.objectContaining({ fatal: true }));
    expect(requestExit).toHaveBeenCalledTimes(1);
    expect(requestExit).toHaveBeenCalledWith(false);
  });

  it('trips the fuse on 3 distinct uncaught exceptions within 60s', () => {
    const { guard, requestExit } = makeGuard();
    guard.uncaughtException(errorAt('a', 'one.js:1'), 'runtime');
    vi.advanceTimersByTime(10_000);
    guard.uncaughtException(errorAt('b', 'two.js:2'), 'runtime');

    expect(requestExit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(10_000);
    guard.uncaughtException(errorAt('c', 'three.js:3'), 'runtime');
    expect(requestExit).toHaveBeenCalledTimes(1);
    expect(requestExit).toHaveBeenCalledWith(true);
  });

  it('does not trip the fuse when sources repeat or the window passes', () => {
    const { guard, requestExit } = makeGuard();
    guard.uncaughtException(errorAt('a', 'one.js:1'), 'runtime');
    guard.uncaughtException(errorAt('a', 'one.js:1'), 'runtime');
    vi.advanceTimersByTime(90_000);
    guard.uncaughtException(errorAt('b', 'two.js:2'), 'runtime');
    vi.advanceTimersByTime(90_000);
    guard.uncaughtException(errorAt('c', 'three.js:3'), 'runtime');

    expect(requestExit).not.toHaveBeenCalled();
  });

  it('dedupes dialogs for the same signature inside the dedup window', () => {
    const { guard, notify } = makeGuard();
    guard.unhandledRejection(errorAt('flaky', 'same.js:1'));
    vi.advanceTimersByTime(5_000);
    guard.unhandledRejection(errorAt('flaky', 'same.js:1'));
    expect(notify).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_000);
    guard.unhandledRejection(errorAt('flaky', 'same.js:1'));
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledWith({
      message: 'flaky',
      stack: 'Error: flaky\n    at same.js:1',
      logPath: '/userData/logs/errors-20261212.log',
    });
  });

  it('keeps running when the notification surface itself throws', () => {
    const requestExit = vi.fn();
    const guard = createCrashGuard({
      record: vi.fn(),
      notify: () => {
        throw new Error('dialog exploded');
      },
      requestExit,
      logPath: () => null,
    });
    expect(() => guard.uncaughtException(errorAt('a', 'one.js:1'), 'runtime')).not.toThrow();
    expect(requestExit).not.toHaveBeenCalled();
  });
});

describe('firstStackFrames', () => {
  it('caps the stack shown in the dialog', () => {
    const stack = ['Error: x', '    at a (1.js:1)', '    at b (2.js:2)', '    at c (3.js:3)'].join(
      '\n'
    );
    expect(firstStackFrames(stack, 2)).toBe('Error: x\nat a (1.js:1)\nat b (2.js:2)');
    expect(firstStackFrames(undefined)).toBe('');
  });
});
