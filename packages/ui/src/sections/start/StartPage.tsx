import { useState, type FormEvent, type ReactNode } from 'react';
import { Button, Input } from 'antd';
import {
  PictureOutlined,
  SearchOutlined,
  SettingOutlined,
  TagsOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import type { MessageKey } from 'i18n';
import { ConsolePage } from '../../console/ConsolePage';
import { useI18n } from '../../i18n';
import { desktopApi } from '../../bridge/types';
import './start.css';

const SHORTCUTS: Array<{ id: string; href: string; icon: ReactNode; labelKey: MessageKey }> = [
  { id: 'library', href: 'trove://library/', icon: <PictureOutlined />, labelKey: 'nav.library' },
  { id: 'tags', href: 'trove://tags/', icon: <TagsOutlined />, labelKey: 'nav.tags' },
  {
    id: 'automations',
    href: 'trove://automations/',
    icon: <ThunderboltOutlined />,
    labelKey: 'nav.automations',
  },
  {
    id: 'settings',
    href: 'trove://settings/',
    icon: <SettingOutlined />,
    labelKey: 'nav.settings',
  },
];

function StartContent() {
  const { t } = useI18n();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const target = value.trim();
    if (!target) return;
    setError('');
    try {
      const result = (await desktopApi().navigate(target, {})) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (result && result.ok === false) {
        setError(
          result.error === 'blocked-scheme' ? t('shell.unsupportedAddress') : t('start.openFailed')
        );
      }
    } catch {
      setError(t('start.openFailed'));
    }
  }

  return (
    <div className="start-inner">
      <h1 className="start-brand">Trove</h1>
      <form className="start-search" onSubmit={submit}>
        <Input
          size="large"
          autoFocus
          spellCheck={false}
          prefix={<SearchOutlined aria-hidden="true" />}
          placeholder={t('shell.addressPlaceholder')}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-label={t('shell.addressPlaceholder')}
        />
        <Button type="primary" size="large" htmlType="submit">
          {t('start.open')}
        </Button>
      </form>
      {error && <p className="start-error">{error}</p>}
      <h2 className="start-heading">{t('start.shortcuts')}</h2>
      <nav className="start-shortcuts" aria-label={t('start.shortcuts')}>
        {SHORTCUTS.map((shortcut) => (
          <a
            key={shortcut.id}
            className="start-shortcut"
            href={shortcut.href}
            target="_blank"
            rel="noreferrer"
          >
            <span className="start-shortcut-icon" aria-hidden="true">
              {shortcut.icon}
            </span>
            <span>{t(shortcut.labelKey)}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}

export function StartPage() {
  return (
    <ConsolePage className="start-page" titleKey="nav.start">
      <StartContent />
    </ConsolePage>
  );
}
