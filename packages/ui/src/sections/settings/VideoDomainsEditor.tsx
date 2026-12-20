import { useEffect, useState } from 'react';
import { Button, Input, Select, Space, Switch } from 'antd';
import type { VideoCaptureHostConfig, VideoCaptureMode } from '../../console/types';
import { useI18n } from '../../i18n';

export interface VideoDomainRow {
  host: string;
  mode: VideoCaptureMode;
  fillGaps: boolean;
  captureEnabled: boolean;
}

export function normalizeDomainInput(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return '';
  return trimmed
    .replace(/^https?:\/\//, '')
    .replace(/^\*\./, '')
    .replace(/^\./, '')
    .split('/')[0]
    .split(':')[0];
}

export function rowsFromConfig(
  config: Record<string, VideoCaptureHostConfig> | undefined
): VideoDomainRow[] {
  return Object.entries(config ?? {}).map(([host, entry]) => ({
    host,
    mode: entry?.mode ?? 're-download',
    fillGaps: entry?.fillGaps === true,
    captureEnabled: true,
  }));
}

export function domainsToConfig(rows: VideoDomainRow[]): Record<string, VideoCaptureHostConfig> {
  const next: Record<string, VideoCaptureHostConfig> = {};
  for (const row of rows) {
    if (!row.captureEnabled) continue;
    const host = normalizeDomainInput(row.host);
    if (!host) continue;
    next[host] = { mode: row.mode, fillGaps: row.fillGaps };
  }
  return next;
}

interface VideoDomainsEditorProps {
  value: VideoDomainRow[];
  onCommit: (rows: VideoDomainRow[]) => void;
  onInvalid?: (kind: 'invalid' | 'duplicate', host: string) => void;
}

export function VideoDomainsEditor({ value, onCommit, onInvalid }: VideoDomainsEditorProps) {
  const { t } = useI18n();
  const [rows, setRows] = useState<VideoDomainRow[]>(value);

  useEffect(() => {
    setRows(value);
  }, [value]);

  function commit(next: VideoDomainRow[]): void {
    setRows(next);
    onCommit(next);
  }

  function handleHostChange(index: number, host: string): void {
    setRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, host } : row))
    );
  }

  function handleHostCommit(index: number): void {
    const row = rows[index];
    if (!row || !row.host.trim()) return;
    const host = normalizeDomainInput(row.host);
    if (!host || host.length > 253 || host.includes(' ')) {
      onInvalid?.('invalid', row.host.trim());
      return;
    }
    const duplicate = rows.some(
      (other, otherIndex) => otherIndex !== index && normalizeDomainInput(other.host) === host
    );
    if (duplicate) {
      onInvalid?.('duplicate', host);
      return;
    }
    commit(rows.map((item, rowIndex) => (rowIndex === index ? { ...item, host } : item)));
  }

  return (
    <Space direction="vertical" size={6} className="full-width">
      {rows.length === 0 ? (
        <span className="video-domain-empty">{t('settings.domainNone')}</span>
      ) : (
        rows.map((row, index) => (
          <div className="video-domain-row" key={index}>
            <Input
              size="small"
              value={row.host}
              placeholder="example.com"
              aria-label={t('settings.domainHost')}
              onChange={(event) => handleHostChange(index, event.target.value)}
              onBlur={() => handleHostCommit(index)}
            />
            <Select
              size="small"
              value={row.mode}
              aria-label={t('settings.domainMode')}
              onChange={(mode) =>
                commit(
                  rows.map((item, rowIndex) =>
                    rowIndex === index ? { ...item, mode: mode as VideoCaptureMode } : item
                  )
                )
              }
              options={[
                { value: 're-download', label: t('settings.mode.redownload') },
                { value: 'buffer-only', label: t('settings.mode.bufferOnly') },
              ]}
            />
            <Switch
              size="small"
              checked={row.captureEnabled}
              aria-label={t('settings.domainCapture')}
              onChange={(checked) =>
                commit(
                  rows.map((item, rowIndex) =>
                    rowIndex === index ? { ...item, captureEnabled: checked } : item
                  )
                )
              }
              checkedChildren={t('settings.on')}
              unCheckedChildren={t('settings.off')}
            />
            <Switch
              size="small"
              checked={row.fillGaps}
              aria-label={t('settings.domainFillGaps')}
              onChange={(checked) =>
                commit(
                  rows.map((item, rowIndex) =>
                    rowIndex === index ? { ...item, fillGaps: checked } : item
                  )
                )
              }
              checkedChildren={t('settings.on')}
              unCheckedChildren={t('settings.off')}
            />
            <Button
              size="small"
              onClick={() => commit(rows.filter((_item, rowIndex) => rowIndex !== index))}
            >
              {t('settings.domainRemove')}
            </Button>
          </div>
        ))
      )}
      <Button
        size="small"
        onClick={() =>
          setRows([
            ...rows,
            {
              host: '',
              mode: 're-download',
              fillGaps: false,
              captureEnabled: true,
            },
          ])
        }
      >
        {t('settings.domainAdd')}
      </Button>
    </Space>
  );
}
