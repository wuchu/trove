import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { MessageKey } from 'i18n';
import type {
  CaptureSessionSnapshot,
  CaptureStateSnapshot,
  GlassState,
  TabsState,
} from '../bridge/types';
import { useDesktopEvent } from '../bridge/hooks';
import { getMediaBaseUrl, refreshMediaBaseUrl } from '../console/runtime';
import { useI18n } from '../i18n';
import { captureThumbnailUrl, formatBytes, mediaKind } from './preview';
import {
  HOVER_PREVIEW_ERROR_HEIGHT,
  HOVER_PREVIEW_ERROR_WIDTH,
  fitHoverPreviewSize,
  hoverPreviewImageUrl,
  probeImageSize,
  renderablePreviewSource,
} from './hover-preview';

const api = window.desktop;

/** Reset target for the resize divider; the host enforces the real bounds. */
const DEFAULT_CAPTURE_WIDTH = 320;

type ActivityEntry = CaptureSessionSnapshot['activity'][number];

interface TabPanelState {
  capture: CaptureSessionSnapshot | null;
}

function emptyTabState(): TabPanelState {
  return { capture: null };
}

function hasAppTab(state: TabsState | null): boolean {
  return state?.tabs.find((tab) => tab.active)?.kind === 'internal';
}

const STATUS_KEYS: Record<ActivityEntry['status'], MessageKey> = {
  saved: 'capture.status.saved',
  skipped: 'capture.status.skipped',
  failed: 'capture.status.failed',
  processing: 'capture.status.processing',
};

const REASON_KEYS: Record<string, MessageKey> = {
  duplicate: 'capture.reason.duplicate',
  'too-small': 'capture.reason.too-small',
  'too-large': 'capture.reason.too-large',
  'too-large-after-read': 'capture.reason.too-large-after-read',
  'video-too-small': 'capture.reason.video-too-small',
  'video-too-large': 'capture.reason.video-too-large',
  'video-disabled': 'capture.reason.video-disabled',
  'streaming-segment': 'capture.reason.streaming-segment',
  'incomplete-coverage': 'capture.reason.incomplete-coverage',
  'unsupported-media': 'capture.reason.unsupported-media',
};

function entryStatusText(entry: ActivityEntry, t: (key: MessageKey) => string): string {
  if (entry.duplicate) return t('capture.status.duplicate');
  const base = t(STATUS_KEYS[entry.status]);
  if (entry.status !== 'skipped' || !entry.reason) return base;
  const reason = REASON_KEYS[entry.reason] ? t(REASON_KEYS[entry.reason]) : entry.reason;
  return `${base} · ${reason}`;
}

function entryStatusTone(entry: ActivityEntry): string {
  return entry.duplicate ? 'duplicate' : entry.status;
}

function entryHasMedia(entry: ActivityEntry): boolean {
  return Boolean(entry.hash) && mediaKind(entry.mimeType) !== 'file';
}

function entryIsImageSource(entry: ActivityEntry): boolean {
  if (mediaKind(entry.mimeType) === 'image') return true;
  return (
    entry.kind === 'image' ||
    entry.kind === 'img' ||
    entry.kind === 'background' ||
    entry.kind === 'poster'
  );
}

function kindGlyph(entry: ActivityEntry): string {
  const kind = mediaKind(entry.mimeType);
  if (kind === 'image') return 'IMG';
  if (kind === 'video') return 'VID';
  if (entry.kind === 'background') return 'BG';
  if (entry.kind === 'audio') return 'AUD';
  return 'MED';
}

function entryKindLabel(entry: ActivityEntry): string {
  const kind = mediaKind(entry.mimeType);
  if (kind === 'image') return 'IMG';
  if (kind === 'video') return 'VID';
  if (entry.kind === 'background') return 'BG';
  if (entry.kind === 'audio') return 'AUD';
  return 'MED';
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : value;
}

function FeedRow({
  entry,
  base,
  expanded,
  onToggle,
  onHover,
  onLeave,
}: {
  entry: ActivityEntry;
  base: string;
  expanded: boolean;
  onToggle: (entry: ActivityEntry) => void;
  onHover: (entry: ActivityEntry, anchorTop: number) => void;
  onLeave: (entryId: string) => void;
}) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const hasMedia = entryHasMedia(entry);
  const sourceThumb =
    !hasMedia &&
    entry.status === 'skipped' &&
    !entry.duplicate &&
    entryIsImageSource(entry) &&
    renderablePreviewSource(entry.sourceUrl)
      ? entry.sourceUrl
      : null;
  const thumbSrc = hasMedia ? captureThumbnailUrl(entry.hash ?? '', 'small', base) : sourceThumb;
  const showThumb = Boolean(thumbSrc) && !failed;
  const statusText = entryStatusText(entry, t);
  const metaText = entry.size
    ? `${formatBytes(entry.size)} · ${entry.sourceUrl}`
    : `${formatTimestamp(entry.at)} · ${entry.sourceUrl}`;

  return (
    <div className="capture-feed-item">
      <div
        className="capture-feed-row"
        onMouseEnter={(event) => onHover(entry, event.currentTarget.getBoundingClientRect().top)}
        onMouseLeave={() => onLeave(entry.id)}
      >
        <span className={`capture-feed-thumb${showThumb ? '' : ' is-fallback'}`}>
          {showThumb ? (
            <img src={thumbSrc ?? ''} alt="" loading="lazy" onError={() => setFailed(true)} />
          ) : (
            <span aria-hidden>{kindGlyph(entry)}</span>
          )}
        </span>
        <span className="capture-feed-text" title={entry.sourceUrl}>
          <span className="capture-feed-kind">{entryKindLabel(entry)}</span>
          <span className="capture-feed-meta-text">{metaText}</span>
        </span>
        <button
          type="button"
          className="capture-feed-expand"
          data-expanded={expanded}
          aria-expanded={expanded}
          aria-label={t('capture.detail.toggle')}
          title={t('capture.detail.toggle')}
          onClick={() => onToggle(entry)}
        >
          <span aria-hidden>▾</span>
        </button>
        <span
          className={`capture-status-dot is-${entryStatusTone(entry)}`}
          role="img"
          aria-label={statusText}
          title={statusText}
        />
      </div>
      {expanded ? <EntryMetadata entry={entry} /> : null}
    </div>
  );
}

function EntryMetadata({ entry }: { entry: ActivityEntry }) {
  const { t } = useI18n();
  const statusText = entryStatusText(entry, t);
  const dimensions = entry.width && entry.height ? `${entry.width}×${entry.height}` : '';
  const rows: Array<[MessageKey, string]> = [
    ['capture.detail.type', entry.mimeType || entryKindLabel(entry)],
    ['capture.detail.size', entry.size ? formatBytes(entry.size) : '—'],
    ['capture.detail.capturedAt', formatTimestamp(entry.at)],
  ];
  if (dimensions) rows.push(['capture.detail.dimensions', dimensions]);
  if (entry.hash) rows.push(['capture.detail.hash', entry.hash]);
  if (entry.sourceUrl) rows.push(['capture.detail.source', entry.sourceUrl]);
  if (entry.pageUrl) rows.push(['capture.detail.page', entry.pageUrl]);

  return (
    <div className="capture-feed-details">
      <div className="capture-feed-detail-row">
        <span className="dt">{t('capture.detail.status')}</span>
        <span className="dd" title={statusText}>
          {statusText}
        </span>
      </div>
      {rows.map(([key, value]) => (
        <div className="capture-feed-detail-row" key={key}>
          <span className="dt">{t(key)}</span>
          <span className="dd" title={value}>
            {value}
          </span>
        </div>
      ))}
      {entry.duplicate ? (
        <div className="capture-feed-detail-note">{t('capture.detail.duplicateNote')}</div>
      ) : null}
    </div>
  );
}

export function CapturePanel() {
  const { t } = useI18n();
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [activeTabUrl, setActiveTabUrl] = useState('');
  const [records, setRecords] = useState<Record<string, TabPanelState>>({});
  const [activeTabIsApp, setActiveTabIsApp] = useState(false);
  const [mediaBase, setMediaBase] = useState<string>(() => getMediaBaseUrl());
  const [glass, setGlass] = useState<GlassState | null>(null);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
    width: number;
    frame: number | null;
  } | null>(null);
  const hoverToken = useRef(0);
  const hoverEntryId = useRef<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const current = activeTabId ? records[activeTabId] : undefined;
  const capture = current?.capture ?? null;
  const feed = capture?.activity ?? [];
  const sessionActive = capture?.status === 'active';
  const disabledByTab = activeTabIsApp || !activeTabId;

  const panelTitle = (() => {
    if (disabledByTab) return t('capture.title');
    const raw = activeTabUrl || capture?.pageUrl || '';
    try {
      const host = new URL(raw).hostname.replace(/^www\./, '');
      if (host) return host;
    } catch {
      // Fall back to the generic panel title.
    }
    return t('capture.title');
  })();

  const updateTab = useCallback(
    (tabId: string, updater: (current: TabPanelState) => TabPanelState) => {
      setRecords((existing) => ({
        ...existing,
        [tabId]: updater(existing[tabId] ?? emptyTabState()),
      }));
    },
    []
  );

  const hideHover = useCallback(() => {
    hoverEntryId.current = null;
    hoverToken.current += 1;
    void api.captureHoverPreviewHide().catch(() => undefined);
  }, []);

  useEffect(() => {
    hideHover();
    setExpandedId(null);
  }, [activeTabId, hideHover]);

  useEffect(() => () => hideHover(), [hideHover]);

  useDesktopEvent(api.onTabs, (state: TabsState) => {
    if (!state || !Array.isArray(state.tabs)) return;
    setActiveTabId(state.activeTabId);
    setActiveTabUrl(state.tabs.find((tab) => tab.active)?.url ?? '');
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

  useDesktopEvent(api.onCaptureState, (state: CaptureStateSnapshot) => {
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

  useDesktopEvent(api.onGlass, (state) => {
    if (state) setGlass(state);
  });

  useEffect(() => {
    let active = true;
    api
      .getGlass()
      .then((state) => {
        if (active && state) setGlass(state);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const glassActive = glass?.active === true;
    document.body.classList.toggle('window-glass', glassActive);
    document.body.classList.toggle('glass-liquid', glassActive && glass?.backend === 'liquid');
  }, [glass]);

  function sendWidth(width: number, commit: boolean): void {
    void api.capturePanelSetWidth(width, commit).catch(() => undefined);
  }

  function flushDragWidth(width: number): void {
    const current = drag.current;
    if (!current) return;
    current.width = width;
    if (current.frame !== null) return;
    current.frame = requestAnimationFrame(() => {
      const pending = drag.current;
      if (!pending) return;
      pending.frame = null;
      sendWidth(pending.width, false);
    });
  }

  function stopDrag(commit: boolean): void {
    const current = drag.current;
    if (!current) return;
    if (current.frame !== null) cancelAnimationFrame(current.frame);
    drag.current = null;
    document.body.classList.remove('capture-resizing');
    if (commit) sendWidth(current.width, true);
  }

  function onDividerPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const width = window.innerWidth;
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: width,
      width,
      frame: null,
    };
    document.body.classList.add('capture-resizing');
  }

  function onDividerPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    flushDragWidth(Math.round(current.startWidth + (current.startX - event.clientX)));
  }

  function onDividerPointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
    if (drag.current?.pointerId !== event.pointerId) return;
    stopDrag(true);
  }

  function onDividerPointerCancel(event: ReactPointerEvent<HTMLDivElement>): void {
    if (drag.current?.pointerId !== event.pointerId) return;
    stopDrag(false);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const current = drag.current;
      if (event.key !== 'Escape' || !current) return;
      event.preventDefault();
      const start = current.startWidth;
      if (current.frame !== null) cancelAnimationFrame(current.frame);
      drag.current = null;
      document.body.classList.remove('capture-resizing');
      sendWidth(start, false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .tabsGetState()
      .then((state) => {
        if (cancelled || !state || !Array.isArray(state.tabs)) return;
        setActiveTabId(state.activeTabId);
        setActiveTabUrl(state.tabs.find((tab) => tab.active)?.url ?? '');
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
  }, [activeTabId, updateTab]);

  function toggleCapture(): void {
    if (!activeTabId) return;
    const tabId = activeTabId;
    if (sessionActive) {
      void api.captureStop(tabId).catch(() => undefined);
      return;
    }
    void api
      .captureStart(tabId)
      .then((result) => {
        if (result && result.ok === false) {
          // The toggle reflects session state; a failed start leaves it idle.
        }
      })
      .catch(() => undefined);
  }

  function startHover(entry: ActivityEntry, anchorTop: number): void {
    hoverEntryId.current = entry.id;
    const token = ++hoverToken.current;
    if (entry.status === 'processing') {
      void api.captureHoverPreviewHide().catch(() => undefined);
      return;
    }

    const url = hoverPreviewImageUrl(entry, mediaBase);
    if (!url) {
      void api
        .captureHoverPreview({
          error: true,
          width: HOVER_PREVIEW_ERROR_WIDTH,
          height: HOVER_PREVIEW_ERROR_HEIGHT,
          anchorTop,
        })
        .catch(() => undefined);
      return;
    }

    const known = entry.width && entry.height ? { width: entry.width, height: entry.height } : null;
    void (known ? Promise.resolve(known) : probeImageSize(url)).then((natural) => {
      if (token !== hoverToken.current) return;
      const size = fitHoverPreviewSize(natural?.width, natural?.height);
      void api
        .captureHoverPreview({
          url,
          error: natural ? undefined : true,
          width: size.width,
          height: size.height,
          anchorTop,
        })
        .catch(() => undefined);
    });
  }

  function endHover(entryId: string): void {
    if (hoverEntryId.current !== entryId) return;
    hideHover();
  }

  return (
    <section id="capture">
      <div
        className="capture-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('capture.resizer.label')}
        onPointerDown={onDividerPointerDown}
        onPointerMove={onDividerPointerMove}
        onPointerUp={onDividerPointerUp}
        onPointerCancel={onDividerPointerCancel}
        onDoubleClick={() => {
          if (!drag.current) sendWidth(DEFAULT_CAPTURE_WIDTH, true);
        }}
      />
      <header className="capture-header">
        <h2 title={activeTabUrl || undefined}>{panelTitle}</h2>
        <button
          type="button"
          className="capture-toggle"
          data-active={sessionActive}
          disabled={disabledByTab}
          aria-label={sessionActive ? t('capture.toggle.stop') : t('capture.toggle.start')}
          title={
            disabledByTab
              ? t('capture.notWebPage')
              : sessionActive
                ? t('capture.toggle.stop')
                : t('capture.toggle.start')
          }
          onClick={toggleCapture}
        >
          <svg className="capture-toggle-play" viewBox="0 0 24 24" aria-hidden focusable="false">
            <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
          </svg>
          <span className="capture-toggle-stop" aria-hidden />
        </button>
      </header>
      <div className="capture-body">
        <div className="capture-feed" onScroll={hideHover}>
          {disabledByTab ? (
            <div className="capture-feed-empty muted">{t('capture.notWebPage')}</div>
          ) : feed.length === 0 ? (
            <div className="capture-feed-empty muted">{t('capture.feed.empty')}</div>
          ) : (
            feed.map((entry) => (
              <FeedRow
                key={entry.id}
                entry={entry}
                base={mediaBase}
                expanded={expandedId === entry.id}
                onToggle={(picked) =>
                  setExpandedId((current) => (current === picked.id ? null : picked.id))
                }
                onHover={startHover}
                onLeave={endHover}
              />
            ))
          )}
        </div>
      </div>
    </section>
  );
}
