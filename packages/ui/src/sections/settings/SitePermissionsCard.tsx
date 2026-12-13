import { useEffect, useState } from 'react';
import { Button, Card, Space, Table, Typography, message } from 'antd';
import type { SitePermissionDecision } from '../../bridge/types';
import { useI18n } from '../../i18n';

const api = window.desktop;
const { Text } = Typography;

export function SitePermissionsCard() {
  const { t } = useI18n();
  const [decisions, setDecisions] = useState<SitePermissionDecision[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    let cancelled = false;
    void api
      .permissionDecisionsList()
      .then((result) => {
        if (!cancelled && result?.ok) setDecisions(result.decisions ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const revoke = async (origin: string, permission: string) => {
    setBusy(`${origin}|${permission}`);
    try {
      const result = await api.permissionDecisionsRevoke(origin, permission);
      if (result?.ok) {
        setDecisions(result.decisions ?? []);
        messageApi.success(t('settings.sitePermissionRevoked'));
      } else {
        messageApi.error(result?.error || t('settings.sitePermissionRevokeFailed'));
      }
    } catch (error) {
      messageApi.error(String(error));
    } finally {
      setBusy(null);
    }
  };

  const clearAll = async () => {
    if (!window.confirm(t('settings.sitePermissionClearConfirm'))) return;
    setBusy('clear');
    try {
      const result = await api.permissionDecisionsClear();
      if (result?.ok) {
        setDecisions(result.decisions ?? []);
        messageApi.success(t('settings.sitePermissionCleared'));
      } else {
        messageApi.error(result?.error || t('settings.sitePermissionClearFailed'));
      }
    } catch (error) {
      messageApi.error(String(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card
      className="options-card"
      title={t('settings.sitePermissions')}
      extra={
        decisions.length > 0 ? (
          <Button danger size="small" loading={busy === 'clear'} onClick={() => void clearAll()}>
            {t('settings.sitePermissionClearAll')}
          </Button>
        ) : null
      }
    >
      {contextHolder}
      <Space direction="vertical" size="small" className="full-width">
        <Text type="secondary" style={{ fontSize: 12 }}>
          {t('settings.sitePermissionsDescription')}
        </Text>
        {decisions.length === 0 ? (
          <Text type="secondary">{t('settings.sitePermissionsEmpty')}</Text>
        ) : (
          <Table<SitePermissionDecision>
            size="small"
            pagination={false}
            rowKey={(row) => `${row.origin}|${row.permission}`}
            dataSource={decisions}
            columns={[
              {
                title: t('settings.sitePermissionOrigin'),
                dataIndex: 'origin',
                ellipsis: true,
              },
              {
                title: t('settings.sitePermissionName'),
                dataIndex: 'permission',
              },
              {
                title: t('settings.sitePermissionDecision'),
                dataIndex: 'allowed',
                width: 90,
                render: (allowed: boolean) =>
                  allowed ? t('settings.sitePermissionAllow') : t('settings.sitePermissionDeny'),
              },
              {
                title: '',
                width: 90,
                render: (_value, row) => (
                  <Button
                    size="small"
                    loading={busy === `${row.origin}|${row.permission}`}
                    onClick={() => void revoke(row.origin, row.permission)}
                  >
                    {t('settings.sitePermissionRevoke')}
                  </Button>
                ),
              },
            ]}
          />
        )}
      </Space>
    </Card>
  );
}
