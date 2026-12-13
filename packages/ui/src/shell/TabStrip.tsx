import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  AudioMutedOutlined,
  CloseOutlined,
  ExclamationCircleOutlined,
  GlobalOutlined,
  HomeOutlined,
  LoadingOutlined,
  PictureOutlined,
  PlusOutlined,
  RobotOutlined,
  SettingOutlined,
  SoundOutlined,
  TagsOutlined,
  ThunderboltOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { desktopApi, type BrowserTabState } from '../bridge/types';
import { useI18n } from '../i18n';
import { tabIdentityTile } from './tab-identity';

/**
 * Icons already resolved by the main process are kept here so re-renders and
 * tab switches do not re-issue an IPC call per visible tab.
 */
const faviconMemory = new Map<string, string | null>();

export function clearFaviconMemory(): void {
  faviconMemory.clear();
}

function useFaviconDataUrl(faviconUrl: string | null): string | null {
  const [dataUrl, setDataUrl] = useState<string | null>(() =>
    faviconUrl ? (faviconMemory.get(faviconUrl) ?? null) : null
  );

  useEffect(() => {
    if (!faviconUrl) {
      setDataUrl(null);
      return;
    }
    const known = faviconMemory.get(faviconUrl);
    if (known !== undefined) {
      setDataUrl(known);
      return;
    }
    let active = true;
    void desktopApi()
      .tabFavicon(faviconUrl)
      .then((result) => {
        const value = result?.dataUrl ?? null;
        faviconMemory.set(faviconUrl, value);
        if (active) setDataUrl(value);
      })
      .catch(() => {
        faviconMemory.set(faviconUrl, null);
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [faviconUrl]);

  return dataUrl;
}

function internalRouteIcon(route: string | null) {
  switch (route) {
    case 'start':
      return <HomeOutlined />;
    case 'library':
      return <PictureOutlined />;
    case 'tags':
      return <TagsOutlined />;
    case 'automations':
      return <ThunderboltOutlined />;
    case 'settings':
      return <SettingOutlined />;
    default:
      return <GlobalOutlined />;
  }
}

function IdentitySlot({ tab }: { tab: BrowserTabState }) {
  const { t } = useI18n();
  const dataUrl = useFaviconDataUrl(tab.faviconUrl);

  if (tab.error) {
    return (
      <span className="tab-identity is-error" title={tab.error} aria-hidden="true">
        <ExclamationCircleOutlined />
      </span>
    );
  }
  if (tab.loading) {
    return (
      <span
        className="tab-identity is-loading"
        aria-label={t('shell.tabLoading')}
        aria-hidden="true"
      >
        <LoadingOutlined spin />
      </span>
    );
  }
  if (!tab.secure) {
    return (
      <span className="tab-identity is-insecure" title={t('shell.tabInsecure')} aria-hidden="true">
        <WarningOutlined />
      </span>
    );
  }
  if (tab.kind === 'internal') {
    return (
      <span className="tab-identity tab-tile tab-tile-app" title={tab.url} aria-hidden="true">
        {internalRouteIcon(tab.route)}
      </span>
    );
  }
  if (dataUrl) {
    return <img className="tab-identity tab-favicon" src={dataUrl} alt="" aria-hidden="true" />;
  }
  const tile = tabIdentityTile(tab.url);
  if (tile) {
    return (
      <span
        className="tab-identity tab-tile"
        style={{ ['--tab-tile-hue' as string]: String(tile.hue) }}
        aria-hidden="true"
      >
        {tile.letter}
      </span>
    );
  }
  return (
    <span className="tab-identity tab-tile tab-tile-app" aria-hidden="true">
      <GlobalOutlined />
    </span>
  );
}

export interface TabStripProps {
  tabs: BrowserTabState[];
  onActivate(tabId: string, focus?: boolean): void;
  onClose(tabId: string): void;
  onMute(tabId: string, muted: boolean): void;
  onCreate(): void;
  onContextMenu(tabId: string, x: number, y: number): void;
}

/**
 * The strip is a single tab stop: only the selected tab is in the sequential
 * order, and the arrow keys move the selection inside the list. Activating by
 * arrow deliberately keeps focus in the strip so a second press continues.
 */
export function TabStrip({
  tabs,
  onActivate,
  onClose,
  onMute,
  onCreate,
  onContextMenu,
}: TabStripProps) {
  const { t } = useI18n();
  const listRef = useRef<HTMLDivElement | null>(null);

  function moveSelection(index: number): void {
    const target = tabs[index];
    if (!target) return;
    if (!target.active) onActivate(target.id, false);
    const element = [...(listRef.current?.children ?? [])].find(
      (child) => (child as HTMLElement).dataset.tabId === target.id
    ) as HTMLElement | undefined;
    element?.focus();
    element?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function openMenu(element: HTMLElement): void {
    const tabId = element.dataset.tabId;
    if (!tabId) return;
    const rect = element.getBoundingClientRect();
    onContextMenu(tabId, rect.left, rect.bottom);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const element = event.target as HTMLElement;
    const index = element.dataset.tabId
      ? tabs.findIndex((tab) => tab.id === element.dataset.tabId)
      : -1;
    if (index < 0) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveSelection(Math.min(index + 1, tabs.length - 1));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveSelection(Math.max(index - 1, 0));
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveSelection(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveSelection(tabs.length - 1);
    } else if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      event.preventDefault();
      openMenu(element);
    }
  }

  return (
    <div id="tab-strip" className="tab-strip">
      <div id="tab-list" className="tab-list" role="tablist" ref={listRef} onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <div
            key={tab.id}
            data-tab-id={tab.id}
            className={[
              'tab',
              tab.active ? 'active' : '',
              tab.loading ? 'loading' : '',
              tab.error ? 'error' : '',
              tab.owner === 'agent' ? 'tab-ai' : '',
              tab.kind === 'internal' ? 'tab-internal' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            role="tab"
            aria-selected={tab.active}
            tabIndex={tab.active ? 0 : -1}
            title={tab.url || tab.title}
            onClick={() => {
              if (!tab.active) onActivate(tab.id);
            }}
            onAuxClick={(event) => {
              if (event.button === 1 && tab.closable) {
                event.preventDefault();
                onClose(tab.id);
              }
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              onContextMenu(tab.id, event.clientX, event.clientY);
            }}
          >
            <IdentitySlot tab={tab} />
            <span className="tab-title">
              {tab.owner === 'agent' && <RobotOutlined className="tab-agent" aria-hidden="true" />}
              {tab.title || t('shell.newTab')}
            </span>
            {(tab.audible || tab.muted) && (
              <button
                type="button"
                className={['tab-audio', tab.muted ? 'is-muted' : ''].filter(Boolean).join(' ')}
                title={tab.muted ? t('shell.tabUnmute') : t('shell.tabMute')}
                aria-label={tab.muted ? t('shell.tabUnmute') : t('shell.tabMute')}
                onClick={(event) => {
                  event.stopPropagation();
                  onMute(tab.id, !tab.muted);
                }}
              >
                {tab.muted ? (
                  <AudioMutedOutlined aria-hidden="true" />
                ) : (
                  <SoundOutlined aria-hidden="true" />
                )}
              </button>
            )}
            {tab.capturing && (
              <span
                className="tab-capture-dot"
                title={t('shell.capturingThisTab')}
                aria-label={t('shell.capturingThisTab')}
              />
            )}
            {tab.closable && (
              <button
                type="button"
                className="tab-close"
                title={t('shell.closeTab')}
                aria-label={t('shell.closeTab')}
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
              >
                <CloseOutlined aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>
      <button
        id="tab-new"
        type="button"
        title={t('shell.newTab')}
        aria-label={t('shell.newTab')}
        onClick={onCreate}
      >
        <PlusOutlined aria-hidden="true" />
      </button>
    </div>
  );
}
