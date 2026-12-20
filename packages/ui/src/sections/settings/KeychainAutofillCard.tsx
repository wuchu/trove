import { useEffect, useState } from 'react';
import { Card, Space, Switch, Typography, message } from 'antd';
import { useI18n } from '../../i18n';

const api = window.desktop;
const { Text } = Typography;

export function KeychainAutofillCard() {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    let cancelled = false;
    void api
      .appGetPreferences()
      .then((preferences) => {
        if (cancelled) return;
        setEnabled(preferences?.keychainAutofill === true);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = async (next: boolean) => {
    setSaving(true);
    try {
      const result = await api.appSetKeychainAutofill(next);
      if (result?.ok) {
        setEnabled(next);
      } else {
        messageApi.error(result?.error || t('settings.keychainAutofillSaveFailed'));
      }
    } catch (error) {
      messageApi.error(
        error instanceof Error ? error.message : t('settings.keychainAutofillSaveFailed')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="options-card" title={t('settings.keychainAutofill')}>
      {contextHolder}
      <div className="status-row">
        <Space direction="vertical" size={2}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {t('settings.keychainAutofillDescription')}
          </Text>
        </Space>
        <Switch
          checked={enabled}
          loading={!ready || saving}
          disabled={!ready}
          aria-label={t('settings.keychainAutofill')}
          onChange={(checked) => void toggle(checked)}
        />
      </div>
    </Card>
  );
}
