import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Select } from 'antd';
import type { MessageKey } from 'i18n';
import type { CaptureSessionSnapshot, MediaCandidate, TabsState } from '../bridge/types';
import { useDesktopEvent } from '../bridge/hooks';
import { getMediaBaseUrl, refreshMediaBaseUrl } from '../console/runtime';
import { useI18n } from '../i18n';
import {
  captureFileUrl,
  captureThumbnailUrl,
  formatBytes,
  initialCandidatePreview,
  isContextBoundSource,
  mediaKind,
  reduceCandidatePreview,
  type CandidatePreviewEvent,
  type CandidatePreviewState,
} from './preview';

const api = window.desktop;

type SavedItem = CaptureSessionSnapshot['recentItems'][number];

interface LocalLogEntry {
  id: number;
  kind: string;
  detail: string;
}

interface CaptureEvent {
  kind?: string;
  at?: unknown;
  [key: string]: unknown;
}

interface TabPanelState {
  capture: CaptureSessionSnapshot | null;
  candidates: MediaCandidate[];
  selected: Set<number>;
  previews: Record<string, CandidatePreviewState>;
  log: LocalLogEntry[];
}

function emptyTabState(): TabPanelState {
  return { capture: null, candidates: [], selected: new Set(), previews: {}, log: [] };
}

function formatEvent(event: CaptureEvent): string {
  const details: Record<string, unknown> = { ...event };
  delete details.at;
  delete details.kind;
  const text = JSON.stringify(details);
  return text && text !== '{}' ? text.slice(0, 220) : '';
}

function hasAppTab(state: TabsState | null): boolean {
  const active = state?.tabs.find((tab) => tab.active) as
    | (TabsState['tabs'][number] & { kind?: string })
    | undefined;
  return active?.kind === 'app';
}

function kindGlyph(kind: string | undefined): string {
  switch (kind) {
    case 'img':
      return 'IMG';
    case 'background':
      return 'BG';
    case 'poster':
      return 'VID';
    default:
      return 'MED';
  }
}

function SavedItemTile({
  item,
  base,
  onOpen,
}: {
  item: SavedItem;
  base: string;
  onOpen: (item: SavedItem) => void;
}) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const kind = mediaKind(item.mimeType);
  const fallback = failed || kind === 'file';

  return (
    <button
      type="button"
      className="capture-recent-item"
      title={formatBytes(item.size)}
      onClick={() => onOpen(item)}
    >
      <span className={`capture-recent-thumb${fallback ? ' is-fallback' : ''}`}>
        {fallback ? (
          <span className="capture-recent-fallback" aria-hidden>
            {kind === 'video' ? 'VID' : kind === 'image' ? 'IMG' : 'MED'}
          </span>
        ) : (
          <img
            src={captureThumbnailUrl(item.hash, 'large', base)}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        )}
      </span>
      {item.duplicate ? (
        <span className="capture-recent-badge">{t('capture.recent.duplicate')}</span>
      ) : null}
      <span className="capture-recent-meta">
        <span className="capture-recent-kind">
          {kind === 'video' ? 'VID' : kind === 'image' ? 'IMG' : 'MED'}
        </span>
        <span>{formatBytes(item.size)}</span>
      </span>
    </button>
  );
}

function CandidateRow({
  tabId,
  candidate,
  index,
  checked,
  preview,
  onToggle,
  onPreview,
}: {
  tabId: string;
  candidate: MediaCandidate;
  index: number;
  checked: boolean;
  preview: CandidatePreviewState;
  onToggle: (index: number, checked: boolean) => void;
  onPreview: (url: string, event: CandidatePreviewEvent) => void;
}) {
  const { t } = useI18n();
  const rowRef = useRef<HTMLLabelElement | null>(null);
  const requested = useRef(false);

  useEffect(() => {
    if (preview.status === 'idle') requested.current = false;
  }, [preview.status]);

  useEffect(() => {
    if (preview.status !== 'idle') return;
    const load = () => {
      if (requested.current) return;
      requested.current = true;
      if (isContextBoundSource(candidate.url)) {
        onPreview(candidate.url, { type: 'fallback' });
        return;
      }
      onPreview(candidate.url, { type: 'load' });
      void api
        .capturePreviewCandidate({ tabId, url: candidate.url, pageUrl: candidate.pageUrl })
        .then((result) => {
          onPreview(
            candidate.url,
            result.ok ? { type: 'ready', dataUrl: result.dataUrl } : { type: 'fallback' }
          );
        })
        .catch(() => onPreview(candidate.url, { type: 'fallback' }));
    };

    const node = rowRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      load();
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        load();
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [candidate.url, candidate.pageUrl, preview.status, tabId, onPreview]);

  const dimensions =
    candidate.width && candidate.height ? ` · ${candidate.width}×${candidate.height}` : '';

  return (
    <label ref={rowRef} className="candidate">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onToggle(index, event.target.checked)}
      />
      <span
        className="candidate-thumb"
        aria-hidden
        title={
          preview.status === 'ready'
            ? undefined
            : preview.status === 'loading'
              ? t('capture.preview.loading')
              : t('capture.preview.unavailable')
        }
      >
        {preview.status === 'ready' ? (
          <img src={preview.dataUrl} alt="" loading="lazy" />
        ) : preview.status === 'loading' ? (
          <span className="candidate-thumb-skeleton" />
        ) : (
          <span className="candidate-thumb-icon">{kindGlyph(candidate.kind)}</span>
        )}
      </span>
      <span className="candidate-meta">
        <span className="candidate-kind">{`${candidate.kind || 'media'}${dimensions}`}</span>
        <span className="candidate-url" title={candidate.url}>
          {candidate.url}
        </span>
      </span>
    </label>
  );
}

function PreviewOverlay({
  item,
  base,
  onClose,
}: {
  item: SavedItem;
  base: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const kind = mediaKind(item.mimeType);
  return (
    <div
      className="capture-preview-overlay"
      role="dialog"
      aria-modal="false"
      aria-label={t('capture.preview.title')}
    >
      <button
        type="button"
        className="capture-preview-close"
        aria-label={t('capture.preview.close')}
        onClick={onClose}
      >
        ×
      </button>
      <div className="capture-preview-body">
        {kind === 'video' ? (
          <video
            controls
            playsInline
            preload="metadata"
            poster={captureThumbnailUrl(item.hash, 'large', base)}
            src={captureFileUrl(item.hash, base)}
          />
        ) : (
          <img src={captureFileUrl(item.hash, base)} alt="" />
        )}
      </div>
      <div className="capture-preview-meta">{`${item.mimeType} · ${formatBytes(item.size)}`}</div>
    </div>
  );
}

export function CapturePanel() {
  const { t } = useI18n();
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [records, setRecords] = useState<Record<string, TabPanelState>>({});
  const [activeTabIsApp, setActiveTabIsApp] = useState(false);
  const [mediaBase, setMediaBase] = useState<string>(() => getMediaBaseUrl());
  const [previewItem, setPreviewItem] = useState<SavedItem | null>(null);
  const logId = useRef(0);

  const current = activeTabId ? records[activeTabId] : undefined;
  const capture = current?.capture ?? null;
  const candidates = current?.candidates ?? [];
  const selected = current?.selected ?? new Set<number>();
  const localLog = current?.log ?? [];
  const recentItems = capture?.recentItems ?? [];

  function updateTab(tabId: string, updater: (current: TabPanelState) => TabPanelState) {
    setRecords((existing) => ({
      ...existing,
      [tabId]: updater(existing[tabId] ?? emptyTabState()),
    }));
  }

  const updatePreview = useCallback((tabId: string, url: string, event: CandidatePreviewEvent) => {
    setRecords((existing) => {
      const entry = existing[tabId] ?? emptyTabState();
      const previous = entry.previews[url] ?? { status: 'idle' as const };
      return {
        ...existing,
        [tabId]: {
          ...entry,
          previews: { ...entry.previews, [url]: reduceCandidatePreview(previous, event) },
        },
      };
    });
  }, []);

  useDesktopEvent(api.onTabs, (state: TabsState) => {
    if (!state || !Array.isArray(state.tabs)) return;
    setActiveTabId(state.activeTabId);
    setActiveTabIsApp(hasAppTab(state));
    setRecords((existing) => {
      const ids = new Set(state.tabs.map((tab) => tab.id));
      const next: Record<string, TabPanelState> = {};
      for (const [tabId, entry] of Object.entries(existing)) {
        if (ids.has(tabId)) next[tabId] = entry;
      }
      return next;
    });
  });

  useDesktopEvent(api.onCaptureState, (state: CaptureSessionSnapshot) => {
    if (!state?.tabId) return;
    updateTab(state.tabId, (entry) => ({ ...entry, capture: state }));
  });

  useEffect(() => {
    let cancelled = false;
    void refreshMediaBaseUrl().then((base) => {
      if (!cancelled) setMediaBase(base);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setPreviewItem(null);
  }, [activeTabId]);

  useEffect(() => {
    if (!previewItem) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewItem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewItem]);

  useEffect(() => {
    let cancelled = false;
    api
      .tabsGetState()
      .then((state) => {
        if (cancelled || !state || !Array.isArray(state.tabs)) return;
        setActiveTabId(state.activeTabId);
        setActiveTabIsApp(hasAppTab(state));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeTabId) return;
    let cancelled = false;
    api
      .captureGetState(activeTabId)
      .then((state) => {
        if (cancelled) return;
        updateTab(activeTabId, (entry) => ({ ...entry, capture: state }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeTabId]);

  function appendLocal(kind: string, detail: unknown) {
    if (!activeTabId) return;
    logId.current += 1;
    const entry: LocalLogEntry = {
      id: logId.current,
      kind,
      detail: String(detail ?? ''),
    };
    updateTab(activeTabId, (current) => ({ ...current, log: [entry, ...current.log] }));
  }

  async function scanPage() {
    if (!activeTabId) return;
    const tabId = activeTabId;
    const result = await api.captureScan(tabId);
    if (!result || result.ok === false) {
      appendLocal('ui-error', result?.error || t('capture.scanFailed'));
      return;
    }
    const found = result.result?.candidates || [];
    updateTab(tabId, (current) => ({
      ...current,
      candidates: found,
      selected: new Set(),
      previews: {},
    }));
    appendLocal('scan', `${found.length}/${result.result?.totalFound ?? 0} candidates`);
  }

  async function saveSelectedCandidates() {
    if (!activeTabId) return;
    const picked = [...selected]
      .sort((a, b) => a - b)
      .map((index) => candidates[index])
      .filter((candidate): candidate is MediaCandidate => Boolean(candidate));
    if (picked.length === 0) return;

    const tabId = activeTabId;
    const result = await api.captureSaveCandidates(picked, tabId);
    if (!result || result.ok === false) {
      appendLocal('ui-error', result?.error || t('capture.saveFailed'));
      return;
    }
    appendLocal('one-shot', JSON.stringify(result.result));
    updateTab(tabId, (current) => ({
      ...current,
      candidates: [],
      selected: new Set(),
      previews: {},
    }));
  }

  const disabledByTab = activeTabIsApp || !activeTabId;
  const sessionActive = capture?.status === 'active';
  const counters = capture?.counters;
  const counterEntries: Array<[MessageKey, number]> = [
    ['capture.counter.saved', counters?.saved ?? 0],
    ['capture.counter.duplicate', counters?.duplicate ?? 0],
    ['capture.counter.skipped', counters?.skipped ?? 0],
    ['capture.counter.failed', counters?.failed ?? 0],
    ['capture.counter.images', counters?.imagesSaved ?? 0],
    ['capture.counter.videos', counters?.videosSaved ?? 0],
    ['capture.counter.muxed', counters?.videosMuxed ?? 0],
  ];
  const events = Array.isArray(capture?.events) ? capture.events.slice(0, 60) : [];
  const statusText = disabledByTab
    ? t('capture.notWebPage')
    : !capture
      ? t('capture.notStarted')
      : sessionActive
        ? t('capture.active', { target: capture.targetLabel || capture.pageUrl || '' })
        : capture.status === 'error'
          ? t('capture.interrupted', {
              reason: capture.errorReason || t('capture.unknownReason'),
            })
          : capture.status === 'stopped'
            ? t('capture.stopped')
            : t('capture.notStarted');

  return (
    <section id="capture">
      <h2>{t('capture.title')}</h2>
      <div className="capture-controls">
        <Button
          type="primary"
          disabled={disabledByTab || sessionActive}
          onClick={() => {
            void api.captureStart(activeTabId ?? undefined).then((result) => {
              if (result && result.ok === false) appendLocal('ui-error', result.error);
            });
          }}
        >
          {t('capture.start')}
        </Button>
        <Button
          disabled={disabledByTab || !sessionActive}
          onClick={() => {
            void api.captureStop(activeTabId ?? undefined).then((result) => {
              if (result && result.ok === false) appendLocal('ui-error', result.error);
            });
          }}
        >
          {t('capture.stop')}
        </Button>
      </div>
      <label className="field">
        <span>{t('capture.videoMode')}</span>
        <Select
          size="small"
          value={capture?.videoMode || 'off'}
          disabled={disabledByTab}
          onChange={(value) => void api.captureSetVideoMode(value, activeTabId ?? undefined)}
          options={[
            { value: 'off', label: t('capture.videoMode.off') },
            { value: 're-download', label: 're-download' },
            { value: 'buffer-only', label: 'buffer-only' },
          ]}
        />
      </label>
      <label className="check">
        <Checkbox
          checked={Boolean(capture?.gapFill)}
          disabled={disabledByTab}
          onChange={(event) =>
            void api.captureSetGapFill(event.target.checked, activeTabId ?? undefined)
          }
        />
        <span>{t('capture.gapFill')}</span>
      </label>
      <div className="muted">{statusText}</div>
      <div className="counters">
        {!disabledByTab &&
          counterEntries.map(([label, value]) => (
            <span key={label} className="counter">{`${t(label)} ${value}`}</span>
          ))}
      </div>
      <div className="capture-recent">
        <div className="capture-recent-head">{t('capture.recent.title')}</div>
        {disabledByTab ? (
          <div className="muted">{t('capture.notWebPage')}</div>
        ) : recentItems.length === 0 ? (
          <div className="muted">{t('capture.recent.empty')}</div>
        ) : (
          <div className="capture-recent-grid">
            {[0, 1].map((column) => (
              <div key={column} className="capture-recent-col">
                {recentItems
                  .filter((_item, index) => index % 2 === column)
                  .map((item, index) => (
                    <SavedItemTile
                      key={`${item.hash}-${item.capturedAt}-${column}-${index}`}
                      item={item}
                      base={mediaBase}
                      onOpen={setPreviewItem}
                    />
                  ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="capture-actions">
        <Button disabled={disabledByTab} onClick={() => void scanPage()}>
          {t('capture.scanPage')}
        </Button>
        <Button
          disabled={disabledByTab || selected.size === 0}
          onClick={() => void saveSelectedCandidates()}
        >
          {t('capture.saveSelected')}
        </Button>
      </div>
      <div className="candidates">
        {disabledByTab ? null : candidates.length === 0 ? (
          <div className="muted">{t('capture.notScanned')}</div>
        ) : (
          candidates.map((candidate, index) => (
            <CandidateRow
              key={`${candidate.url}-${index}`}
              tabId={activeTabId ?? ''}
              candidate={candidate}
              index={index}
              checked={selected.has(index)}
              preview={current?.previews[candidate.url] ?? initialCandidatePreview(candidate.url)}
              onToggle={(target, checked) => {
                if (!activeTabId) return;
                updateTab(activeTabId, (entry) => {
                  const next = new Set(entry.selected);
                  if (checked) next.add(target);
                  else next.delete(target);
                  return { ...entry, selected: next };
                });
              }}
              onPreview={(url, event) => {
                if (activeTabId) updatePreview(activeTabId, url, event);
              }}
            />
          ))
        )}
      </div>
      <div className="capture-log">
        {!disabledByTab &&
          localLog.map((entry) => (
            <div key={entry.id} className="event">
              <span className="event-kind">{entry.kind}</span> {entry.detail}
            </div>
          ))}
        {!disabledByTab &&
          events.map((event, index) => {
            const details = formatEvent(event as CaptureEvent);
            return (
              <div key={index} className="event">
                <span className="event-kind">{String(event.kind || 'event')}</span>
                {details ? ` ${details}` : null}
              </div>
            );
          })}
      </div>
      {previewItem ? (
        <PreviewOverlay item={previewItem} base={mediaBase} onClose={() => setPreviewItem(null)} />
      ) : null}
    </section>
  );
}
