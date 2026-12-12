/**
 * Main-process crash guard.
 *
 * Decides what happens when the Electron main process hits an uncaught
 * exception or an unhandled rejection: always record to the crash-log sink,
 * keep running at runtime, and pull the plug (fuse) when the app shows a
 * pattern of independent failures. Electron APIs (dialog, clipboard, app)
 * are injected from main.ts so this module stays unit-testable in Node.
 */

const FUSE_WINDOW_MS = 60_000;
const FUSE_DISTINCT_SOURCES = 3;
const DIALOG_DEDUP_WINDOW_MS = 60_000;

export type CrashPhase = 'startup' | 'runtime';

export interface CrashDetails {
  message: string;
  stack?: string;
  logPath: string | null;
}

export interface CrashGuardOptions {
  /** Persist a redacted crash record. */
  record: (entry: { message: string; stack?: string; fatal: boolean }) => void;
  /** Surface a user-visible, copyable error notice. Must not throw. */
  notify: (details: CrashDetails) => void;
  /** Persist state and quit gracefully (fuse), or exit during startup. */
  requestExit: (fatalPattern: boolean) => void;
  /** Location of the active crash log, shown in the dialog. */
  logPath: () => string | null;
  now?: () => number;
}

export interface CrashGuard {
  uncaughtException(error: unknown, phase: CrashPhase): void;
  unhandledRejection(reason: unknown): void;
}

function describeError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return {
      message: error.message || String(error),
      stack: error.stack,
    };
  }
  return { message: String(error) };
}

/** Stable identity of a failure source: the first stack frame, else the message. */
function signature(stack: string | undefined, message: string): string {
  if (stack) {
    const frame = stack
      .split('\n')
      .map((line) => line.trim())
      .find((line, index) => index > 0 && line.length > 0);
    if (frame) return frame;
  }
  return message;
}

export function createCrashGuard(options: CrashGuardOptions): CrashGuard {
  const now = options.now ?? (() => Date.now());
  const fuseHits = new Map<string, number>();
  const lastDialogAt = new Map<string, number>();

  function dedupNotify(sig: string, details: CrashDetails): void {
    const ts = now();
    const previous = lastDialogAt.get(sig);
    if (previous !== undefined && ts - previous < DIALOG_DEDUP_WINDOW_MS) return;
    lastDialogAt.set(sig, ts);
    try {
      options.notify(details);
    } catch {
      // A broken dialog must not mask the recorded crash.
    }
  }

  function prune(map: Map<string, number>): string[] {
    const ts = now();
    for (const [key, at] of map) {
      if (ts - at > FUSE_WINDOW_MS) map.delete(key);
    }
    return [...map.keys()];
  }

  function uncaughtException(error: unknown, phase: CrashPhase): void {
    const { message, stack } = describeError(error);
    const sig = signature(stack, message);
    options.record({ message, stack, fatal: phase === 'startup' });

    if (phase === 'startup') {
      // Fail fast before the app is usable; conventional exit.
      options.requestExit(false);
      return;
    }

    dedupNotify(sig, { message, stack, logPath: options.logPath() });

    fuseHits.set(sig, now());
    if (prune(fuseHits).length >= FUSE_DISTINCT_SOURCES) {
      options.record({
        message: `crash fuse tripped: ${FUSE_DISTINCT_SOURCES} distinct uncaught exceptions within ${FUSE_WINDOW_MS}ms`,
        fatal: true,
      });
      options.requestExit(true);
    }
  }

  function unhandledRejection(reason: unknown): void {
    const { message, stack } = describeError(reason);
    const sig = signature(stack, message);
    options.record({ message: `unhandled rejection: ${message}`, stack, fatal: false });
    dedupNotify(sig, { message, stack, logPath: options.logPath() });
  }

  return { uncaughtException, unhandledRejection };
}

/** First stack frames shown inside the error dialog detail text. */
export function firstStackFrames(stack: string | undefined, count = 4): string {
  if (!stack) return '';
  return stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, count + 1)
    .join('\n');
}
