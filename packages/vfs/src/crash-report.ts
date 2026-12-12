/**
 * Standalone-entry crash reporting (`app` and `vfs` process entries).
 *
 * Contract with the desktop host: on an uncaught exception or unhandled
 * rejection the entry prints exactly one line to stderr shaped as
 * `TROVE_CRASH {json}` with fields `process`, `version`, `profile`,
 * `message`, `stack?`, `ts`, then exits non-zero so the supervising
 * lifecycle (BackendManager restart, or the developer's shell) takes over.
 * These entries never write files — the desktop main process owns durable
 * crash-log persistence and redaction (`packages/desktop/src/diagnostics`).
 */

import fs from 'fs';
import path from 'path';

const TROVE_CRASH_MARKER = 'TROVE_CRASH ';

export interface TroveCrashLine {
  process: string;
  version: string;
  profile: string;
  message: string;
  stack?: string;
  ts: string;
}

export function crashMarkerLine(line: TroveCrashLine): string {
  return `${TROVE_CRASH_MARKER}${JSON.stringify(line)}`;
}

/** Detect and parse a piped backend line; returns null for ordinary logs. */
export function parseCrashMarker(rawLine: string): TroveCrashLine | null {
  const index = rawLine.indexOf(TROVE_CRASH_MARKER);
  if (index === -1) return null;
  const payload = rawLine.slice(index + TROVE_CRASH_MARKER.length).trim();
  try {
    const parsed = JSON.parse(payload) as Partial<TroveCrashLine>;
    if (typeof parsed.message !== 'string' || typeof parsed.process !== 'string') {
      return null;
    }
    return {
      process: parsed.process,
      version: typeof parsed.version === 'string' ? parsed.version : 'unknown',
      profile: typeof parsed.profile === 'string' ? parsed.profile : 'unknown',
      message: parsed.message,
      ...(typeof parsed.stack === 'string' ? { stack: parsed.stack } : {}),
      ts: typeof parsed.ts === 'string' ? parsed.ts : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export interface CrashReportingOptions {
  /** Entry identity written into the marker line ("app" or "vfs"). */
  processName: string;
  version: string;
  profile: string;
  /** Exit hook so tests can observe the requested code without killing vitest. */
  exit?: (code: number) => void;
  /** Event source; defaults to `process`. Injectable for tests. */
  emitter?: {
    on(event: 'uncaughtException', listener: (error: unknown) => void): void;
    on(event: 'unhandledRejection', listener: (reason: unknown) => void): void;
  };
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

/**
 * Register process-level handlers: one `TROVE_CRASH` stderr line per crash,
 * then a non-zero exit so the supervisor restarts the process.
 */
export function installCrashReporting(options: CrashReportingOptions): void {
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const report = (kind: string, error: unknown): void => {
    const { message, stack } = describeError(error);
    try {
      console.error(
        crashMarkerLine({
          process: options.processName,
          version: options.version,
          profile: options.profile,
          message: `${kind}: ${message}`,
          ...(stack ? { stack } : {}),
          ts: new Date().toISOString(),
        })
      );
    } catch {
      // stderr unavailable; exit below still signals the crash.
    }
    exit(1);
  };
  const emitter = options.emitter ?? process;
  emitter.on('uncaughtException', (error) => report('uncaughtException', error));
  emitter.on('unhandledRejection', (reason) => report('unhandledRejection', reason));
}

/** Read a package version at runtime without importing JSON into the build graph. */
export function readPackageVersion(dir: string): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
      version?: string;
    };
    return pkg.version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
