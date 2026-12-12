import { describe, expect, it } from 'vitest';
import { formatDiagnosticsReport } from '../src/sections/settings/diagnostics-report';
import type { CrashRecord, DiagnosticsReport } from '../src/bridge/types';

const record: CrashRecord = {
  ts: '2026-12-12T10:00:00.000Z',
  level: 'fatal',
  process: 'backend',
  profile: 'development',
  version: '0.1.0',
  message: 'app crash (version 0.1.0, profile development): Cookie=[redacted]',
  stack: 'Error: boom\n    at fn (a.ts:1:1)\n    at b (c.ts:2:2)\n    at d (e.ts:3:3)',
};

const report: DiagnosticsReport = {
  appVersion: '0.1.0',
  electronVersion: '33.0.0',
  nodeVersion: '20.19.0',
  chromiumVersion: '130.0.0.0',
  profile: 'development',
  dataHomePath: '/home/dev/.trove-dev',
  userDataPath: '/home/dev/Library/Application Support/trove',
  logDir: '/home/dev/Library/Application Support/trove/logs',
  workspacePath: null,
  backend: {
    status: 'unavailable',
    wsUrl: 'ws://127.0.0.1:9527',
    httpBaseUrl: 'http://127.0.0.1:9527',
    restarts: 3,
    error: 'process exited: token=[redacted]',
  },
  recentErrors: [record],
};

describe('formatDiagnosticsReport', () => {
  it('emits stable-shaped environment and backend fields', () => {
    const text = formatDiagnosticsReport(report);
    expect(text.split('\n').slice(0, 9)).toEqual([
      'Trove diagnostics',
      'appVersion: 0.1.0',
      'electron: 33.0.0',
      'node: 20.19.0',
      'chromium: 130.0.0.0',
      'profile: development',
      'dataHome: /home/dev/.trove-dev',
      'userData: /home/dev/Library/Application Support/trove',
      'workspace: unknown',
    ]);
    expect(text).toContain(
      'backend: status=unavailable restarts=3 error=process exited: token=[redacted]'
    );
    expect(text).toContain('recentErrors (1):');
  });

  it('renders redacted records with a truncated stack', () => {
    const text = formatDiagnosticsReport(report);
    expect(text).toContain('[2026-12-12T10:00:00.000Z] fatal/backend: ');
    expect(text).toContain('Error: boom | at fn (a.ts:1:1) | at b (c.ts:2:2)');
    expect(text).not.toContain('e.ts:3:3');
    expect(text).toContain('[redacted]');
    expect(text).not.toMatch(/Cookie=[^[]/);
  });

  it('defaults the backend line when state is missing', () => {
    const text = formatDiagnosticsReport({
      ...report,
      backend: null,
      recentErrors: [],
    });
    expect(text).toContain('backend: status=unknown restarts=0');
    expect(text).toContain('recentErrors (0):');
    expect(text).not.toContain('error=');
  });
});
