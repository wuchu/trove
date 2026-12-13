/**
 * Crash log sink for the desktop main process.
 *
 * Appends redacted JSONL records to `<userData>/logs/errors-YYYYMMDD.log`,
 * rotating when the active file exceeds the size cap and keeping at most
 * `keepFiles` files in total. The module deliberately avoids Electron
 * imports: `configureCrashLog` is called once from main.ts with the
 * profile-scoped userData directory, so the sink stays unit-testable and
 * every write funnels through this single redacting choke point.
 *
 * Backend crash reporting contract: the `app`/`vfs` entries never write
 * files; on an unexpected error they print one `TROVE_CRASH {json}` line
 * (fields `process`, `version`, `profile`, `message`, `stack?`, `ts`; see
 * `packages/vfs/src/crash-report.ts`) to stderr. `BackendManager` pipes
 * stderr here via `ingestBackendLine`, so persistence is main-process-owned.
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseCrashMarker } from 'vfs';
import { redactEvent } from './redact';

export type CrashProcess = 'main' | 'backend' | 'app' | 'vfs' | 'renderer';
export type CrashLevel = 'warn' | 'err' | 'fatal';

export interface CrashRecord {
  ts: string;
  level: CrashLevel;
  process: CrashProcess;
  profile: string;
  version: string;
  message: string;
  stack?: string;
}

export interface CrashLogOptions {
  dir: string;
  profile: string;
  version: string;
  maxBytes?: number;
  keepFiles?: number;
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_KEEP_FILES = 4;
const LOG_PREFIX = 'errors-';

interface SinkState {
  dir: string;
  profile: string;
  version: string;
  maxBytes: number;
  keepFiles: number;
}

let sink: SinkState | null = null;

export function configureCrashLog(options: CrashLogOptions): void {
  sink = {
    dir: options.dir,
    profile: options.profile,
    version: options.version,
    maxBytes: options.maxBytes ?? DEFAULT_MAX_BYTES,
    keepFiles: options.keepFiles ?? DEFAULT_KEEP_FILES,
  };
  fs.mkdirSync(sink.dir, { recursive: true, mode: 0o700 });
}

export function crashLogDir(): string | null {
  return sink?.dir ?? null;
}

/** Reset the sink. Only intended for tests. */
export function resetCrashLog(): void {
  sink = null;
}

function logFileName(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${LOG_PREFIX}${y}${m}${d}.log`;
}

export function currentLogFile(now?: Date): string | null {
  return sink ? path.join(sink.dir, logFileName(now)) : null;
}

function rotate(activePath: string, state: SinkState): void {
  const excess = `${activePath}.${state.keepFiles - 1}`;
  if (fs.existsSync(excess)) fs.rmSync(excess, { force: true });
  for (let i = state.keepFiles - 2; i >= 1; i -= 1) {
    const from = `${activePath}.${i}`;
    if (fs.existsSync(from)) fs.renameSync(from, `${activePath}.${i + 1}`);
  }
  fs.renameSync(activePath, `${activePath}.1`);
  pruneToRetention(state);
}

/** Delete rotated files from earlier dates once the total count exceeds retention. */
function pruneToRetention(state: SinkState): void {
  let names: string[];
  try {
    names = fs.readdirSync(state.dir).filter((name) => name.startsWith(LOG_PREFIX));
  } catch {
    return;
  }
  const files = names
    .map((name) => {
      const full = path.join(state.dir, name);
      try {
        return { full, mtime: fs.statSync(full).mtimeMs };
      } catch {
        return null;
      }
    })
    .filter((file): file is { full: string; mtime: number } => file !== null)
    .sort((a, b) => b.mtime - a.mtime);
  for (const file of files.slice(state.keepFiles)) {
    try {
      fs.rmSync(file.full, { force: true });
    } catch {
      // Best-effort cleanup; the next rotation retries.
    }
  }
}

export function writeCrashLog(
  record: {
    level: CrashLevel;
    process: CrashProcess;
    message: string;
    stack?: string;
  },
  now = new Date()
): void {
  if (!sink) return;
  const state = sink;
  try {
    const entry: CrashRecord = redactEvent({
      ts: now.toISOString(),
      level: record.level,
      process: record.process,
      profile: state.profile,
      version: state.version,
      message: record.message,
      ...(record.stack ? { stack: record.stack } : {}),
    });
    const activePath = path.join(state.dir, logFileName(now));
    fs.appendFileSync(activePath, `${JSON.stringify(entry)}\n`, 'utf8');
    if (fs.statSync(activePath).size >= state.maxBytes) {
      rotate(activePath, state);
    }
  } catch {
    // A crash-log failure must never throw back into an exception handler.
  }
}

function errorFromUnknown(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return { message: error.message || String(error), stack: error.stack };
  }
  return { message: String(error) };
}

export function writeErrorCrash(
  process: CrashProcess,
  level: CrashLevel,
  error: unknown,
  now?: Date
): void {
  const { message, stack } = errorFromUnknown(error);
  writeCrashLog({ level, process, message, stack }, now);
}

/**
 * Persist a line piped from the backend utility process.
 *
 * `TROVE_CRASH` marker lines (contract in `vfs/src/crash-report.ts`; the
 * backend never writes files itself — persistence is main-process-owned)
 * become fatal structured records; other stderr lines are kept at `err`
 * level so the log covers everything the backend reported before exit.
 */
export function ingestBackendLine(stream: 'out' | 'err', line: string): void {
  const crash = parseCrashMarker(line);
  if (crash) {
    writeCrashLog({
      level: 'fatal',
      process: 'backend',
      message: `${crash.process} crash (version ${crash.version}, profile ${crash.profile}): ${crash.message}`,
      stack: crash.stack,
    });
    return;
  }
  if (stream === 'err') {
    writeCrashLog({ level: 'err', process: 'backend', message: line });
  }
}

/** Tail the newest records across the rotated series, newest first. */
export function readRecentErrors(limit: number, now = new Date()): CrashRecord[] {
  if (!sink || limit <= 0) return [];
  const state = sink;
  const activePath = path.join(state.dir, logFileName(now));
  const ordered: string[] = [];
  for (let i = state.keepFiles - 1; i >= 1; i -= 1) {
    const rotated = `${activePath}.${i}`;
    if (fs.existsSync(rotated)) ordered.push(rotated);
  }
  ordered.push(activePath);

  const records: CrashRecord[] = [];
  for (const file of ordered) {
    let text = '';
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as CrashRecord;
        if (parsed && typeof parsed.ts === 'string' && typeof parsed.message === 'string') {
          records.push(parsed);
        }
      } catch {
        // Skip malformed lines from interrupted writes.
      }
    }
  }
  return records.slice(-limit).reverse();
}
