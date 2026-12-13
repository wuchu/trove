import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, Space, Tag, Typography } from 'antd';
import type { CrashRecord, DiagnosticsReport } from '../../bridge/types';
import { useDesktopEvent } from '../../bridge/hooks';
import { useI18n } from '../../i18n';
import { formatDiagnosticsReport } from './diagnostics-report';

const api = window.desktop;
const { Text } = Typography;

const LEVEL_COLORS: Record<CrashRecord['level'], string> = {
  warn: 'warning',
  err: 'error',
  fatal: 'error',
};

export function DiagnosticsCard() {
  const { t } = useI18n();
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  const refresh = useCallback(() => {
    setBusy('refresh');
    api
      .diagnosticsGetReport()
      .then((result) => {
        if (result?.ok && result.report) setReport(result.report);
        else setFeedback(result?.error || t('settings.diagnostics.loadFailed'));
      })
      .catch(() => setFeedback(t('settings.diagnostics.loadFailed')))
      .finally(() => setBusy(null));
  }, [t]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useDesktopEvent(api.onBackendState, () => {
    api
      .diagnosticsGetReport()
      .then((result) => {
        if (result?.ok && result.report) setReport(result.report);
      })
      .catch(() => undefined);
  });

  const copy = async () => {
    if (!report) return;
    setBusy('copy');
    setFeedback('');
    try {
      await navigator.clipboard.writeText(formatDiagnosticsReport(report));
      setFeedback(t('settings.diagnostics.copied'));
    } catch {
      setFeedback(t('settings.diagnostics.copyFailed'));
    } finally {
      setBusy(null);
    }
  };

  const openLogs = async () => {
    setBusy('logs');
    setFeedback('');
    try {
      const result = await api.diagnosticsOpenLogs();
      if (!result?.ok) setFeedback(result?.error || t('settings.diagnostics.openLogsFailed'));
    } catch {
      setFeedback(t('settings.diagnostics.openLogsFailed'));
    } finally {
      setBusy(null);
    }
  };

  const rows: Array<[string, string | undefined]> = report
    ? [
        [t('settings.diagnostics.appVersion'), report.appVersion],
        ['Electron', report.electronVersion],
        ['Node', report.nodeVersion],
        ['Chromium', report.chromiumVersion],
        [t('settings.diagnostics.profile'), report.profile],
        [t('settings.diagnostics.dataHome'), report.dataHomePath],
        [t('settings.diagnostics.userData'), report.userDataPath],
        [t('settings.diagnostics.workspace'), report.workspacePath ?? '—'],
        [t('settings.diagnostics.logDir'), report.logDir ?? '—'],
      ]
    : [];

  return (
    <Card
      className="options-card"
      title={t('settings.diagnostics.title')}
      extra={
        <Space>
          <Button
            size="small"
            onClick={() => void copy()}
            disabled={!report}
            loading={busy === 'copy'}
          >
            {t('settings.diagnostics.copy')}
          </Button>
          <Button size="small" onClick={() => void openLogs()} loading={busy === 'logs'}>
            {t('settings.diagnostics.openLogs')}
          </Button>
          <Button size="small" onClick={refresh} loading={busy === 'refresh'}>
            {t('settings.refreshAll')}
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={8} className="full-width">
        {rows.length === 0 && <Text type="secondary">{feedback || '—'}</Text>}
        {rows.map(([label, value]) => (
          <div className="diagnostics-row" key={label}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {label}
            </Text>
            <Text code title={value}>
              {value ?? '—'}
            </Text>
          </div>
        ))}
        {report?.backend && (
          <div className="diagnostics-row">
            <Text type="secondary" style={{ fontSize: 12 }}>
              {t('settings.diagnostics.backend')}
            </Text>
            <Space size={6}>
              <Badge
                status={report.backend.status === 'running' ? 'success' : 'error'}
                text={`${report.backend.status} (${t('settings.diagnostics.restarts', {
                  count: report.backend.restarts,
                })})`}
              />
              {report.backend.error && (
                <Text type="danger" style={{ fontSize: 12 }} title={report.backend.error}>
                  {report.backend.error}
                </Text>
              )}
            </Space>
          </div>
        )}
        <div>
          <Text strong style={{ fontSize: 12 }}>
            {t('settings.diagnostics.recentErrors')}
          </Text>
          {report && report.recentErrors.length === 0 && (
            <Text type="secondary" style={{ display: 'block', fontSize: 12 }}>
              {t('settings.diagnostics.noErrors')}
            </Text>
          )}
          <div className="diagnostics-errors" role="list">
            {(report?.recentErrors ?? []).map((record, index) => (
              <div className="diagnostics-error-row" role="listitem" key={`${record.ts}-${index}`}>
                <Tag color={LEVEL_COLORS[record.level]}>{record.level}</Tag>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {record.ts} · {record.process}
                </Text>
                <Text style={{ fontSize: 12 }} title={record.stack}>
                  {record.message}
                </Text>
              </div>
            ))}
          </div>
        </div>
        {feedback && <Text type="secondary">{feedback}</Text>}
      </Space>
    </Card>
  );
}
