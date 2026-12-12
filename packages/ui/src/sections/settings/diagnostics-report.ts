import type { CrashRecord, DiagnosticsReport } from '../../bridge/types';

/**
 * Clipboard payload. Field order is stable so bug reports diff cleanly, and
 * every value already went through main-process redaction at the crash-log
 * choke point (`packages/desktop/src/diagnostics/crash-log.ts`).
 */
export function formatDiagnosticsReport(report: DiagnosticsReport): string {
  const lines = [
    'Trove diagnostics',
    `appVersion: ${report.appVersion}`,
    `electron: ${report.electronVersion}`,
    `node: ${report.nodeVersion}`,
    `chromium: ${report.chromiumVersion}`,
    `profile: ${report.profile}`,
    `dataHome: ${report.dataHomePath}`,
    `userData: ${report.userDataPath}`,
    `workspace: ${report.workspacePath ?? 'unknown'}`,
    report.backend
      ? `backend: status=${report.backend.status} restarts=${report.backend.restarts}${
          report.backend.error ? ` error=${report.backend.error}` : ''
        }`
      : 'backend: status=unknown restarts=0',
    `recentErrors (${report.recentErrors.length}):`,
    ...report.recentErrors.map(formatErrorRecord),
  ];
  return lines.join('\n');
}

function formatErrorRecord(record: CrashRecord): string {
  const stack = record.stack
    ? record.stack
        .split('\n')
        .slice(0, 3)
        .map((line) => line.trim())
        .join(' | ')
    : '';
  return [
    `[${record.ts}] ${record.level}/${record.process}: ${record.message}`,
    stack ? `  ${stack}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
