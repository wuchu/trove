import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  BellOutlined,
  CloseOutlined,
  DownOutlined,
  EnvironmentOutlined,
  LockOutlined,
  MessageOutlined,
  MoreOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  StopOutlined,
  UpOutlined,
  VideoCameraOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Popover } from 'antd';
import type {
  BackendState,
  CaptureSessionSnapshot,
  ConfirmRequestState,
  GlassState,
  NavigationState,
  OmniboxRect,
  OmniboxSuggestion,
  PanelState,
  PermissionQueueSnapshot,
  PermissionRequestState,
  SitePermissionDecision,
  TabsState,
  ToolsMenuAction,
  ToolsMenuSnapshot,
  ZoomState,
  WindowChromeState,
} from '../bridge/types';
import { useDesktopEvent } from '../bridge/hooks';
import { useI18n } from '../i18n';
import { BackendNotice, shouldShowBackendNotice } from './BackendNotice';
import {
  shouldApplyInlineCompletion,
  shouldEndSessionOnChromePointer,
  shouldSyncAddressFromNavigation,
} from './omnibox-state';
import { initialLoadBarState, reduceLoadBar } from './load-progress';
import { useLoadProgressLayer } from './use-load-progress';
import { originOf, siteChipState } from './site-chip-state';
import { zoomChipState } from './zoom-chip-state';
import { TabStrip } from './TabStrip';
import { elideUrl } from './url-display';

const api = window.desktop;

function permissionBadgeIcon(permission: string | undefined): ReactNode {
  if (permission === 'media') return <VideoCameraOutlined aria-hidden="true" />;
  if (permission === 'notifications') return <BellOutlined aria-hidden="true" />;
  if (permission === 'geolocation') return <EnvironmentOutlined aria-hidden="true" />;
  return <SafetyCertificateOutlined aria-hidden="true" />;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function Shell() {
  const { t } = useI18n();
  const [nav, setNav] = useState<NavigationState | null>(null);
  const [tabs, setTabs] = useState<TabsState>({ tabs: [], activeTabId: null });
  const [captureRipples, setCaptureRipples] = useState<number[]>([]);
  const seenSavedRef = useRef(new Map<string, { ids: Set<string>; ready: boolean }>());
  const rippleSeqRef = useRef(0);
  const rippleTimersRef = useRef<number[]>([]);
  const [panels, setPanels] = useState<PanelState>({
    chatOpen: true,
    captureOpen: false,
    chatDock: 'off',
  });
  const [zoom, setZoom] = useState<ZoomState | null>(null);
  const [chrome, setChrome] = useState<WindowChromeState>({
    fullscreen: false,
    customTitlebar: true,
  });
  const [glass, setGlass] = useState<GlassState>({
    active: false,
    backend: 'opaque',
    materialStyle: 'none',
    reason: '',
    fullscreen: false,
  });
  const [shellError, setShellError] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findCount, setFindCount] = useState('');
  const [permissionRequests, setPermissionRequests] = useState<PermissionRequestState[]>([]);
  const [confirm, setConfirm] = useState<ConfirmRequestState | null>(null);
  const [backendState, setBackendState] = useState<BackendState | null>(null);
  type ChromePopoverOwner = 'tools' | 'site' | 'zoom';
  const [openPopover, setOpenPopover] = useState<ChromePopoverOwner | null>(null);
  const openPopoverRef = useRef<ChromePopoverOwner | null>(null);
  const [siteDecisions, setSiteDecisions] = useState<SitePermissionDecision[]>([]);
  const [siteLoadedOrigin, setSiteLoadedOrigin] = useState<string | null>(null);
  const [siteBusy, setSiteBusy] = useState<string | null>(null);

  const [address, setAddress] = useState('');
  const [addressFocused, setAddressFocused] = useState(false);
  const [sessionActive, setSessionActive] = useState(false);
  const sessionActiveRef = useRef(false);
  const navRef = useRef<NavigationState | null>(null);
  const [suggestions, setSuggestions] = useState<OmniboxSuggestion[]>([]);
  const [selectedSuggestion, setSelectedSuggestion] = useState(-1);
  const addressRef = useRef<HTMLInputElement>(null);
  const typedPrefix = useRef('');
  const inlineValue = useRef<{ base: string; full: string } | null>(null);
  const inlineSuppressed = useRef(false);
  const suggestionMoved = useRef(false);
  const omniboxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const omniboxRequest = useRef(0);
  const findInputRef = useRef<HTMLInputElement>(null);
  const findTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [loadBar, dispatchLoadBar] = useReducer(reduceLoadBar, initialLoadBarState);
  const loadBarRef = useLoadProgressLayer(loadBar);

  navRef.current = nav;

  useEffect(() => {
    dispatchLoadBar({
      type: 'sync',
      loading: nav?.loading === true,
      progress: nav?.loadProgress ?? 0,
      tabId: tabs.activeTabId ?? null,
    });
  }, [nav?.loading, nav?.loadProgress, tabs.activeTabId]);

  useEffect(() => {
    if (loadBar.phase !== 'completing' && loadBar.phase !== 'fading') return;
    // The fade waits for the completion fill (150 ms) before its 200 ms tween.
    const delay = loadBar.phase === 'completing' ? 600 : 380;
    const type = loadBar.phase === 'completing' ? 'settle' : 'hide';
    const timer = setTimeout(() => dispatchLoadBar({ type }), delay);
    return () => clearTimeout(timer);
  }, [loadBar.phase]);

  const showError = useCallback((message: string) => setShellError(message), []);

  const applyPanelState = useCallback((state: Partial<PanelState> | null) => {
    if (!state) return;
    setPanels((current) => ({
      chatOpen: state.chatOpen !== undefined ? state.chatOpen : current.chatOpen,
      captureOpen: state.captureOpen !== undefined ? state.captureOpen : current.captureOpen,
      chatDock: state.chatDock ?? current.chatDock,
    }));
  }, []);

  const beginAddressSession = useCallback(() => {
    if (sessionActiveRef.current) return;
    sessionActiveRef.current = true;
    setSessionActive(true);
    void api.omniboxSession(true).catch(() => undefined);
  }, []);

  const endAddressSession = useCallback(() => {
    if (!sessionActiveRef.current) return;
    sessionActiveRef.current = false;
    setSessionActive(false);
    typedPrefix.current = '';
    inlineValue.current = null;
    inlineSuppressed.current = false;
    suggestionMoved.current = false;
    setSuggestions([]);
    setSelectedSuggestion(-1);
    setAddress(elideUrl(navRef.current?.url || ''));
    void api.omniboxSession(false).catch(() => undefined);
  }, []);

  useEffect(() => api.onOmniboxClosed(() => endAddressSession()), [endAddressSession]);

  /*
   * Focus alone cannot restart editing: after Escape the field keeps focus, so
   * a later click or keystroke must reopen the session it just closed.
   */
  const ensureAddressSession = useCallback((): boolean => {
    if (sessionActiveRef.current) return false;
    beginAddressSession();
    inlineSuppressed.current = false;
    suggestionMoved.current = false;
    inlineValue.current = null;
    return true;
  }, [beginAddressSession]);

  useEffect(() => {
    if (!sessionActive) return;
    const onPointerDown = (event: PointerEvent) => {
      const ends = shouldEndSessionOnChromePointer({
        sessionActive: sessionActiveRef.current,
        targetIsAddressInput: event.target === addressRef.current,
      });
      if (!ends) return;
      endAddressSession();
      void api.omniboxClose().catch(() => undefined);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [sessionActive, endAddressSession]);

  const activeTab = tabs.tabs.find((tab) => tab.active) ?? null;

  useEffect(() => {
    document.title = activeTab?.title ? `Trove · ${activeTab.title}` : 'Trove';
  }, [activeTab?.title]);

  useEffect(() => {
    document.body.classList.toggle('chat-docked', panels.chatDock === 'docked');
  }, [panels.chatDock]);

  const backendNoticeVisible = shouldShowBackendNotice(backendState);
  useEffect(() => {
    document.body.classList.toggle('backend-notice-active', backendNoticeVisible);
  }, [backendNoticeVisible]);

  useEffect(() => {
    document.body.classList.toggle('window-fullscreen', chrome.fullscreen);
    document.body.classList.toggle('custom-titlebar', chrome.customTitlebar);
  }, [chrome]);

  useEffect(() => {
    document.body.classList.toggle('window-glass', glass.active);
    document.body.classList.toggle('glass-liquid', glass.active && glass.backend === 'liquid');
  }, [glass]);

  useEffect(() => {
    let active = true;
    void api
      .getGlass()
      .then((state) => {
        if (active && state) setGlass(state);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useDesktopEvent(api.onState, setNav);
  useDesktopEvent(api.onTabs, setTabs);

  useDesktopEvent(api.onCaptureState, (snapshot: CaptureSessionSnapshot) => {
    if (!snapshot?.tabId || !Array.isArray(snapshot.activity)) return;
    const savedImages = snapshot.activity.filter(
      (item) =>
        item.status === 'saved' &&
        (item.kind === 'image' || item.kind === 'img' || item.mimeType?.startsWith('image/'))
    );
    const entry = seenSavedRef.current.get(snapshot.tabId) ?? {
      ids: new Set<string>(),
      ready: false,
    };
    const fresh: string[] = [];
    for (const item of savedImages) {
      const key = `${item.id}@${item.at}@${item.hash ?? ''}`;
      if (entry.ids.has(key)) continue;
      entry.ids.add(key);
      fresh.push(key);
    }
    const firstSnapshot = !entry.ready;
    seenSavedRef.current.set(snapshot.tabId, { ids: entry.ids, ready: true });
    if (firstSnapshot || fresh.length === 0) return;
    if (snapshot.tabId !== tabs.activeTabId || snapshot.status !== 'active') return;

    for (let index = 0; index < Math.min(fresh.length, 3); index += 1) {
      const id = ++rippleSeqRef.current;
      setCaptureRipples((list) => [...list.slice(-3), id]);
      const timer = window.setTimeout(() => {
        setCaptureRipples((list) => list.filter((item) => item !== id));
      }, 750);
      rippleTimersRef.current.push(timer);
    }
  });

  useEffect(
    () => () => {
      for (const timer of rippleTimersRef.current) window.clearTimeout(timer);
      rippleTimersRef.current = [];
    },
    []
  );
  useDesktopEvent(api.onPanels, applyPanelState);
  useDesktopEvent(api.onPermissionQueue, (snapshot: PermissionQueueSnapshot) => {
    if (!snapshot) return;
    setPermissionRequests(Array.isArray(snapshot.requests) ? snapshot.requests : []);
  });
  useDesktopEvent(api.onConfirmRequest, (request) => {
    if (!request?.id) return;
    setConfirm(request);
  });
  useDesktopEvent(api.onConfirmResolved, (result) => {
    setConfirm((current) => (current?.id === result.id ? null : current));
  });
  useDesktopEvent(api.onFindResult, (result) => {
    if (!findOpen) return;
    setFindCount(result.matches ? `${result.activeMatchOrdinal}/${result.matches}` : '0/0');
  });
  useDesktopEvent(api.onZoom, setZoom);
  useDesktopEvent(api.onWindowChrome, (state) => {
    if (state) setChrome(state);
  });
  useDesktopEvent(api.onGlass, (state) => {
    if (state) setGlass(state);
  });
  useDesktopEvent(api.onBackendState, (state) => {
    if (!state) return;
    setBackendState(state);
  });

  useEffect(() => {
    let active = true;
    api
      .backendGetState()
      .then((state) => {
        if (active && state) setBackendState(state);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const restartBackend = useCallback(() => {
    api.backendRestart().catch((err) => showError(errorText(err)));
  }, [showError]);

  useEffect(() => {
    let active = true;
    api
      .getWindowChrome()
      .then((state) => {
        if (active && state) setChrome(state);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getState()
      .then((state) => {
        if (active) setNav(state);
      })
      .catch(() => undefined);
    api
      .tabsGetState()
      .then((state) => {
        if (active) setTabs(state);
      })
      .catch(() => undefined);
    api
      .appGetPreferences()
      .then((preferences) => {
        if (active) applyPanelState(preferences);
      })
      .catch(() => undefined);
    api
      .zoomGet()
      .then((result) => {
        if (active && result?.zoom) setZoom(result.zoom);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [applyPanelState]);

  useEffect(() => {
    if (!shouldSyncAddressFromNavigation(sessionActiveRef.current)) return;
    setAddress(elideUrl(nav?.url || ''));
  }, [nav?.url]);

  useEffect(() => {
    if (!addressFocused) return;
    const element = addressRef.current;
    if (!element) return;
    const report = () => runOmniboxQuery(typedPrefix.current, true);
    const observer = new ResizeObserver(report);
    observer.observe(element);
    window.addEventListener('resize', report);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', report);
    };
  }, [addressFocused]);

  const closeFindBar = useCallback(() => {
    if (findTimer.current) clearTimeout(findTimer.current);
    setFindOpen(false);
    setFindQuery('');
    setFindCount('');
    void api.findStop().catch(() => undefined);
  }, []);

  const openFindBar = useCallback(() => {
    setFindOpen(true);
    requestAnimationFrame(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    });
  }, []);

  useEffect(() => api.onFocusFind(openFindBar), [openFindBar]);
  useEffect(
    () =>
      api.onFocusAddressBar(() => {
        addressRef.current?.focus();
        addressRef.current?.select();
      }),
    []
  );

  const runFind = useCallback(
    (start: boolean, query: string) => {
      if (!query) {
        setFindCount('');
        void api.findStop().catch(() => undefined);
        return;
      }
      const action = start ? api.findStart : api.findNext;
      action(query)
        .then((result) => {
          if (!result?.ok) showError(result?.error || t('shell.findFailed'));
        })
        .catch((err) => showError(errorText(err)));
    },
    [showError, t]
  );

  const createBrowserTab = useCallback(async () => {
    setShellError('');
    endAddressSession();
    try {
      const result = await api.tabCreate();
      if (!result?.ok) {
        setShellError(result?.error || t('shell.tabCreateFailed'));
        return;
      }
      if (result.state) setTabs(result.state);
      const state = await api.getState();
      setNav(state);
    } catch (err) {
      setShellError(errorText(err));
    }
  }, [endAddressSession, t]);

  const muteBrowserTab = useCallback(
    async (tabId: string, muted: boolean) => {
      try {
        const result = await api.tabSetMuted(tabId, muted);
        if (!result?.ok) setShellError(result?.error || t('shell.tabMuteFailed'));
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [t]
  );

  const activateBrowserTab = useCallback(
    async (tabId: string, focus = true) => {
      setShellError('');
      endAddressSession();
      try {
        const result = await api.tabActivate(tabId, focus);
        if (!result?.ok) {
          setShellError(result?.error || t('shell.tabActivateFailed'));
          return;
        }
        if (result.state) setTabs(result.state);
        const state = await api.getState();
        setNav(state);
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [endAddressSession, t]
  );

  const closeBrowserTab = useCallback(
    async (tabId: string) => {
      setShellError('');
      try {
        const result = await api.tabClose(tabId);
        if (!result?.ok) {
          setShellError(result?.error || t('shell.tabCloseFailed'));
          return;
        }
        if (result.state) setTabs(result.state);
        const state = await api.getState();
        setNav(state);
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [t]
  );

  const togglePanel = useCallback(
    async (panel: 'chat' | 'capture') => {
      const open = panel === 'chat' ? !panels.chatOpen : !panels.captureOpen;
      try {
        const result = await api.appSetPanelState(panel, open);
        if (!result?.ok) setShellError(result?.error || t('shell.panelToggleFailed'));
        else if (result.panels) applyPanelState(result.panels);
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [applyPanelState, panels.chatOpen, panels.captureOpen, t]
  );

  const setChromePopover = useCallback(
    async (owner: ChromePopoverOwner | null) => {
      if (openPopoverRef.current === owner) return;
      openPopoverRef.current = owner;
      setOpenPopover(owner);
      try {
        const result = await api.setChromePopover(owner !== null);
        if (owner !== null && !result?.ok) {
          openPopoverRef.current = null;
          setOpenPopover(null);
        }
      } catch (err) {
        if (owner !== null) {
          openPopoverRef.current = null;
          setOpenPopover(null);
        }
        showError(errorText(err));
      }
    },
    [showError]
  );

  function onPopoverOpenChange(owner: ChromePopoverOwner, open: boolean): void {
    if (open) {
      if (openPopoverRef.current !== owner) void setChromePopover(owner);
      return;
    }
    if (openPopoverRef.current === owner) void setChromePopover(null);
  }

  const capturingActiveTab = tabs.tabs.some((tab) => tab.active && tab.capturing);
  const activeTabInternal = tabs.tabs.some((tab) => tab.active && tab.kind === 'internal');
  const activePermissionRequests = tabs.activeTabId
    ? permissionRequests.filter((request) => request.tabId === tabs.activeTabId)
    : [];
  const permissionBadgeCount = activePermissionRequests.length;
  const siteState = activeTab ? siteChipState(activeTab) : { visible: false, insecure: false };
  const siteOrigin = activeTab ? originOf(activeTab.url) : null;
  const zoomChip = zoomChipState(zoom?.percent);

  useEffect(() => {
    if (openPopover !== 'site' || !siteOrigin) return;
    let active = true;
    setSiteDecisions([]);
    setSiteLoadedOrigin(null);
    api
      .permissionDecisionsList()
      .then((result) => {
        if (!active) return;
        setSiteDecisions((result?.decisions ?? []).filter((entry) => entry.origin === siteOrigin));
        setSiteLoadedOrigin(siteOrigin);
      })
      .catch(() => {
        if (!active) return;
        setSiteDecisions([]);
        setSiteLoadedOrigin(siteOrigin);
      });
    return () => {
      active = false;
    };
  }, [openPopover, siteOrigin]);

  // Site info is scoped to one origin; a tab switch or a new URL closes it.
  useEffect(() => {
    if (openPopoverRef.current === 'site') void setChromePopover(null);
  }, [tabs.activeTabId, activeTab?.url, setChromePopover]);

  useEffect(() => {
    let active = true;
    api
      .zoomGet()
      .then((result) => {
        if (active && result?.zoom) setZoom(result.zoom);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tabs.activeTabId]);

  // Resetting to 100% unmounts the chip, so the popover must close explicitly.
  useEffect(() => {
    if (openPopoverRef.current === 'zoom' && !zoomChip.visible) void setChromePopover(null);
  }, [zoomChip.visible, setChromePopover]);

  useEffect(() => {
    void api.permissionBubbleFocus(sessionActive).catch(() => undefined);
  }, [sessionActive]);

  useEffect(() => {
    if (permissionBadgeCount === 0) return;
    const report = () => {
      const rect = currentAddressRect();
      if (rect) void api.permissionBubbleAnchor(rect).catch(() => undefined);
    };
    report();
    const element = addressRef.current;
    const observer =
      typeof ResizeObserver !== 'undefined' && element ? new ResizeObserver(report) : null;
    if (observer && element) observer.observe(element);
    window.addEventListener('resize', report);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', report);
    };
  }, [permissionBadgeCount]);

  const respond = useCallback(
    async (allowed: boolean) => {
      if (!confirm) return;
      const request = confirm;
      setConfirm(null);
      try {
        const result = await api.confirmRespond(request.id, allowed);
        if (!result?.ok) setShellError(result?.error || t('shell.responseFailed'));
      } catch (err) {
        setShellError(errorText(err));
      }
    },
    [confirm, t]
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (document.activeElement === addressRef.current) return;
      if (openPopoverRef.current) {
        event.preventDefault();
        if (openPopoverRef.current === 'tools') {
          api.toolsMenuState({ open: false }).catch(() => {});
        }
        void setChromePopover(null);
        return;
      }
      if (confirm) {
        event.preventDefault();
        void respond(false);
        return;
      }
      if (findOpen) {
        event.preventDefault();
        closeFindBar();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeFindBar, confirm, findOpen, respond, setChromePopover]);

  useEffect(() => {
    if (openPopover !== 'tools') return;
    pushToolsMenuSnapshot();
  }, [openPopover, zoom, activeTab?.url]);

  useEffect(() => {
    if (openPopover !== 'tools') return;
    const onPointerDown = (event: PointerEvent) => {
      const el = event.target as HTMLElement | null;
      if (el && typeof el.closest === 'function' && el.closest('#more')) return;
      closeToolsMenu();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [openPopover]);

  const errorMessage = shellError || nav?.error || '';
  const addressFieldClass = [
    'address-field',
    siteState.visible ? 'has-site' : '',
    siteState.insecure ? 'site-insecure' : '',
    zoomChip.visible ? 'has-zoom' : '',
    permissionBadgeCount > 0 ? 'has-permission' : '',
  ]
    .filter(Boolean)
    .join(' ');

  function currentAddressRect(): OmniboxRect | null {
    const element = addressRef.current;
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }

  function applyOmniboxResults(
    result: { suggestions?: OmniboxSuggestion[]; inline?: string | null } | null
  ): void {
    if (!sessionActiveRef.current) return;
    const element = addressRef.current;
    if (!element || document.activeElement !== element) return;
    const list = Array.isArray(result?.suggestions) ? result.suggestions : [];
    const inline = result?.inline ?? null;
    const base = typedPrefix.current;

    if (
      shouldApplyInlineCompletion({
        inline,
        value: element.value,
        base,
        selectionStart: element.selectionStart,
        suppressed: inlineSuppressed.current,
      })
    ) {
      const full = base + (inline ?? '');
      setAddress(full);
      inlineValue.current = { base, full };
      requestAnimationFrame(() => {
        const input = addressRef.current;
        if (input && input.value === full) input.setSelectionRange(base.length, full.length);
      });
    } else {
      if (element.value !== base) setAddress(base);
      inlineValue.current = null;
    }

    setSuggestions(list);
    const next = list.length > 0 ? 0 : -1;
    setSelectedSuggestion(next);
    suggestionMoved.current = false;
    if (next >= 0) void api.omniboxHighlight(next).catch(() => undefined);
  }

  function runOmniboxQuery(query: string, immediate = false): void {
    if (!sessionActiveRef.current) return;
    const rect = currentAddressRect();
    if (!rect) return;
    if (omniboxTimer.current) clearTimeout(omniboxTimer.current);
    const execute = () => {
      const request = ++omniboxRequest.current;
      void api
        .omniboxQuery({ query, rect })
        .then((result) => {
          if (request !== omniboxRequest.current || !result?.ok) return;
          applyOmniboxResults(result);
        })
        .catch((error) => showError(errorText(error)));
    };
    if (immediate) execute();
    else omniboxTimer.current = setTimeout(execute, 100);
  }

  function closeOmnibox(): void {
    if (omniboxTimer.current) clearTimeout(omniboxTimer.current);
    omniboxTimer.current = null;
    endAddressSession();
    void api.omniboxClose().catch(() => undefined);
  }

  function onAddressFocus(): void {
    if (openPopoverRef.current) void setChromePopover(null);
    setAddressFocused(true);
    if (sessionActiveRef.current) return;

    beginAddressSession();
    const url = navRef.current?.url || '';
    inlineSuppressed.current = false;
    suggestionMoved.current = false;
    typedPrefix.current = url;
    inlineValue.current = null;
    setAddress(url);
    requestAnimationFrame(() => {
      const input = addressRef.current;
      if (input && document.activeElement === input) input.select();
    });
    runOmniboxQuery('', true);
  }

  function onAddressBlur(): void {
    setAddressFocused(false);
    setSelectedSuggestion(-1);
    requestAnimationFrame(() => {
      if (!sessionActiveRef.current) return;
      const active = document.activeElement;
      if (active && active !== document.body && active !== addressRef.current) {
        endAddressSession();
        void api.omniboxClose().catch(() => undefined);
      }
    });
  }

  function changeAddress(value: string, composing = false): void {
    ensureAddressSession();
    typedPrefix.current = value;
    inlineValue.current = null;
    suggestionMoved.current = false;
    setAddress(value);
    setSelectedSuggestion(-1);
    if (composing) {
      setSuggestions([]);
      return;
    }
    runOmniboxQuery(value);
  }

  function moveSuggestion(delta: number): boolean {
    if (suggestions.length === 0) return false;
    const start = selectedSuggestion >= 0 ? selectedSuggestion : delta > 0 ? -1 : 0;
    const next = (start + delta + suggestions.length) % suggestions.length;
    suggestionMoved.current = true;
    setSelectedSuggestion(next);
    void api.omniboxHighlight(next).catch(() => undefined);
    return true;
  }

  function acceptSuggestion(suggestion: OmniboxSuggestion, newTab = false): void {
    endAddressSession();
    void api
      .omniboxAccept({ id: suggestion.id, newTab })
      .then((result) => {
        if (result && !result.ok) showError(result.error || t('shell.openFailed'));
      })
      .catch((error) => showError(errorText(error)));
  }

  async function submitAddress(options: { newTab?: boolean; forceUrl?: boolean } = {}) {
    const value = (addressRef.current?.value ?? address).trim();
    await submitValue(value, options);
  }

  /**
   * The one submission path for Enter and paste-and-go. The field keeps the
   * submitted value while the page loads; navigation snapshots replace it once
   * the commit reports the real URL.
   */
  async function submitValue(
    raw: string,
    options: { newTab?: boolean; forceUrl?: boolean } = {}
  ): Promise<void> {
    const value = raw.trim();
    if (!value) return;
    closeOmnibox();
    setAddress(elideUrl(value));
    try {
      const result = (await api.navigate(value, options)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (result && result.ok === false) {
        showError(
          result.error === 'blocked-scheme'
            ? t('shell.unsupportedAddress')
            : result.error || t('shell.cannotOpenAddress')
        );
        return;
      }
      addressRef.current?.blur();
    } catch (error) {
      showError(errorText(error));
    }
  }

  const pasteAndGoRef = useRef<(text: string) => void>(() => undefined);
  pasteAndGoRef.current = (text: string) => {
    void submitValue(text);
  };

  useEffect(() => api.onOmniboxPasteAndGo((text) => pasteAndGoRef.current(text)), []);

  function onAddressKeyDown(event: ReactKeyboardEvent<HTMLInputElement>): void {
    if (event.nativeEvent.isComposing) return;

    if (event.key === 'Backspace' || event.key === 'Delete') {
      inlineSuppressed.current = true;
    } else if (event.key.length === 1) {
      inlineSuppressed.current = false;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (moveSuggestion(event.key === 'ArrowDown' ? 1 : -1)) event.preventDefault();
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const newTab = event.altKey;
      if (suggestionMoved.current && suggestions.length > 0 && selectedSuggestion >= 0) {
        acceptSuggestion(suggestions[selectedSuggestion]!, newTab);
      } else {
        void submitAddress({ newTab, forceUrl: event.metaKey || event.ctrlKey });
      }
      return;
    }

    if (event.key === 'Tab' && !event.shiftKey) {
      if (inlineValue.current) {
        event.preventDefault();
        void submitAddress();
        return;
      }
      if (suggestions.length > 0 && selectedSuggestion >= 0) {
        event.preventDefault();
        acceptSuggestion(suggestions[selectedSuggestion]!, false);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      const current = nav?.url || '';
      const value = addressRef.current?.value ?? address;
      closeOmnibox();
      if (value && current && value !== current) {
        typedPrefix.current = current;
        setAddress(current);
        requestAnimationFrame(() => addressRef.current?.select());
      } else {
        addressRef.current?.blur();
      }
      return;
    }

    if (event.key === 'Delete' && event.shiftKey) {
      const suggestion = suggestions[selectedSuggestion];
      if (suggestion?.kind === 'history' && suggestion.url) {
        event.preventDefault();
        void api
          .omniboxRemoveHistory(suggestion.url)
          .then((result) => {
            if (result?.ok) applyOmniboxResults(result);
          })
          .catch((error) => showError(errorText(error)));
      }
    }
  }

  function onTitleBandDoubleClick(event: ReactMouseEvent<HTMLElement>) {
    if (chrome.fullscreen) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest('button, input, select, textarea, a, .tab, #global-controls')
    ) {
      return;
    }
    void api.toggleWindowZoom().catch(() => undefined);
  }

  function changeFind(value: string) {
    setFindQuery(value);
    if (findTimer.current) clearTimeout(findTimer.current);
    if (!value) {
      setFindCount('');
      void api.findStop().catch(() => undefined);
      return;
    }
    findTimer.current = setTimeout(() => runFind(true, value), 120);
  }

  function onFindKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (findTimer.current) clearTimeout(findTimer.current);
      if (event.shiftKey) {
        if (findQuery) {
          api.findPrevious(findQuery).catch((err) => showError(errorText(err)));
        }
      } else {
        runFind(false, findQuery);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeFindBar();
    }
  }

  async function revokeSiteDecision(origin: string, permission: string): Promise<void> {
    setSiteBusy(`${origin}|${permission}`);
    try {
      const result = await api.permissionDecisionsRevoke(origin, permission);
      if (!result?.ok) {
        showError(result?.error || t('settings.sitePermissionRevokeFailed'));
        return;
      }
      setSiteDecisions((result.decisions ?? []).filter((entry) => entry.origin === origin));
    } catch (error) {
      showError(errorText(error));
    } finally {
      setSiteBusy(null);
    }
  }

  async function resetSiteDecisions(): Promise<void> {
    if (!siteOrigin) return;
    const targets = siteDecisions.slice();
    setSiteBusy('reset');
    try {
      for (const decision of targets) {
        const result = await api.permissionDecisionsRevoke(siteOrigin, decision.permission);
        if (!result?.ok) {
          showError(result?.error || t('settings.sitePermissionClearFailed'));
          return;
        }
      }
      setSiteDecisions([]);
    } catch (error) {
      showError(errorText(error));
    } finally {
      setSiteBusy(null);
    }
  }

  function changeZoom(delta: number) {
    api
      .zoomSet(delta)
      .then((result) => {
        if (result?.zoom) setZoom(result.zoom);
      })
      .catch((err) => showError(errorText(err)));
  }

  function resetZoom() {
    api
      .zoomReset()
      .then((result) => {
        if (result?.zoom) setZoom(result.zoom);
      })
      .catch((err) => showError(errorText(err)));
  }

  function buildToolsMenuSnapshot(): ToolsMenuSnapshot | null {
    const button = document.getElementById('more');
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    return {
      anchor: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      items: [
        { key: 'find', icon: 'search', label: t('shell.findPlaceholder'), shortcut: '\u2318F' },
        {
          key: 'zoom-out',
          icon: 'zoom-out',
          label: t('shell.menuZoomOut'),
          shortcut: '\u2318\u2212',
          dividerBefore: true,
        },
        { key: 'zoom-in', icon: 'zoom-in', label: t('shell.menuZoomIn'), shortcut: '\u2318+' },
        {
          key: 'zoom-reset',
          icon: 'reset',
          label: t('shell.menuZoomReset', { percent: zoom ? zoom.percent : 100 }),
          shortcut: '\u23180',
        },
      ],
    };
  }

  function pushToolsMenuSnapshot(): void {
    const snapshot = buildToolsMenuSnapshot();
    if (!snapshot) return;
    api.toolsMenuState({ open: true, snapshot }).catch((err) => showError(errorText(err)));
  }

  function openToolsMenu(): void {
    onPopoverOpenChange('tools', true);
    pushToolsMenuSnapshot();
  }

  function closeToolsMenu(): void {
    onPopoverOpenChange('tools', false);
    api.toolsMenuState({ open: false }).catch((err) => showError(errorText(err)));
  }

  const toolsMenuActionRef = useRef<(action: ToolsMenuAction) => void>(() => {});
  toolsMenuActionRef.current = (action) => {
    if (openPopoverRef.current === 'tools') void setChromePopover(null);
    if (action.type === 'close') return;
    if (action.key === 'find') openFindBar();
    else if (action.key === 'zoom-out') changeZoom(-0.5);
    else if (action.key === 'zoom-reset') resetZoom();
    else if (action.key === 'zoom-in') changeZoom(0.5);
  };

  useEffect(() => api.onToolsMenuAction((action) => toolsMenuActionRef.current(action)), []);

  const modal = confirm
    ? {
        title: confirm.title || t('shell.confirmTitle'),
        body: confirm.message || '',
        allow: confirm.confirmLabel || t('shell.allow'),
        deny: confirm.denyLabel || t('shell.deny'),
      }
    : null;

  return (
    <>
      <header
        id="titleband"
        aria-label={t('shell.windowTitleBar')}
        onDoubleClick={onTitleBandDoubleClick}
      >
        <div id="titleband-reserve" aria-hidden="true" />
        <TabStrip
          tabs={tabs.tabs}
          onActivate={(tabId, focus) => void activateBrowserTab(tabId, focus)}
          onContextMenu={(tabId, x, y) => void api.tabContextMenu(tabId, x, y)}
          onClose={(tabId) => void closeBrowserTab(tabId)}
          onMute={(tabId, muted) => void muteBrowserTab(tabId, muted)}
          onCreate={() => void createBrowserTab()}
        />
        <div id="global-controls">
          <button
            id="toggle-chat"
            type="button"
            title={t('shell.toggleChat')}
            aria-label={t('shell.toggleChatAria')}
            aria-pressed={panels.chatOpen}
            className={panels.chatOpen ? 'active' : undefined}
            onClick={() => void togglePanel('chat')}
          >
            <MessageOutlined aria-hidden="true" />
          </button>
        </div>
      </header>

      <header id="toolbar">
        <div className="toolbar-row">
          <div className="nav">
            <button
              id="back"
              title={t('shell.back')}
              aria-label={t('shell.back')}
              disabled={!nav?.canGoBack}
              onClick={() => void api.back()}
            >
              <ArrowLeftOutlined aria-hidden="true" />
            </button>
            <button
              id="forward"
              title={t('shell.forward')}
              aria-label={t('shell.forward')}
              disabled={!nav?.canGoForward}
              onClick={() => void api.forward()}
            >
              <ArrowRightOutlined aria-hidden="true" />
            </button>
            <button
              id="reload"
              title={nav?.loading ? t('shell.stop') : t('shell.reload')}
              aria-label={nav?.loading ? t('shell.stop') : t('shell.reload')}
              onClick={() => {
                if (nav?.loading) void api.stop();
                else void api.reload();
              }}
            >
              {nav?.loading ? (
                <StopOutlined aria-hidden="true" />
              ) : (
                <ReloadOutlined aria-hidden="true" />
              )}
            </button>
          </div>
          <div className={addressFieldClass}>
            <span
              ref={loadBarRef}
              className={['address-progress', `is-${loadBar.phase}`].filter(Boolean).join(' ')}
              aria-hidden="true"
            />
            {siteState.visible && (
              <Popover
                open={openPopover === 'site'}
                onOpenChange={(open) => onPopoverOpenChange('site', open)}
                trigger={['click']}
                placement="bottomLeft"
                content={
                  <div className="site-info">
                    <div className="site-info-header">
                      <span className="site-info-origin">{siteOrigin}</span>
                      <span
                        className={
                          siteState.insecure
                            ? 'site-info-security is-insecure'
                            : 'site-info-security'
                        }
                      >
                        {siteState.insecure
                          ? t('shell.siteInfoInsecure')
                          : t('shell.siteInfoSecure')}
                      </span>
                    </div>
                    {siteLoadedOrigin === siteOrigin && siteDecisions.length === 0 && (
                      <p className="site-info-empty">{t('shell.siteInfoEmpty')}</p>
                    )}
                    {siteDecisions.length > 0 && (
                      <ul className="site-info-list">
                        {siteDecisions.map((decision) => (
                          <li key={`${decision.origin}|${decision.permission}`}>
                            <span className="site-info-permission">{decision.permission}</span>
                            <span className="site-info-decision">
                              {decision.allowed
                                ? t('settings.sitePermissionAllow')
                                : t('settings.sitePermissionDeny')}
                            </span>
                            <button
                              type="button"
                              className="site-info-revoke"
                              disabled={siteBusy !== null}
                              onClick={() =>
                                void revokeSiteDecision(decision.origin, decision.permission)
                              }
                            >
                              {t('settings.sitePermissionRevoke')}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {siteDecisions.length > 0 && (
                      <button
                        type="button"
                        className="site-info-reset"
                        disabled={siteBusy !== null}
                        onClick={() => void resetSiteDecisions()}
                      >
                        {t('shell.siteInfoReset')}
                      </button>
                    )}
                  </div>
                }
              >
                <button
                  id="site-chip"
                  type="button"
                  className={siteState.insecure ? 'site-chip is-insecure' : 'site-chip'}
                  title={siteState.insecure ? t('shell.tabInsecure') : t('shell.siteChipSecure')}
                  aria-label={
                    siteState.insecure ? t('shell.siteChipInsecure') : t('shell.siteChipSecure')
                  }
                >
                  {siteState.insecure ? (
                    <>
                      <WarningOutlined aria-hidden="true" />
                      <span className="site-chip-label">{t('shell.siteChipInsecure')}</span>
                    </>
                  ) : (
                    <LockOutlined aria-hidden="true" />
                  )}
                </button>
              </Popover>
            )}
            <input
              id="address"
              ref={addressRef}
              spellCheck={false}
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={suggestions.length > 0}
              aria-controls="omnibox-overlay"
              placeholder={t('shell.addressPlaceholder')}
              value={address}
              onChange={(event) =>
                changeAddress(
                  event.target.value,
                  (event.nativeEvent as InputEvent).isComposing === true
                )
              }
              onCompositionEnd={(event) => {
                inlineSuppressed.current = false;
                runOmniboxQuery(event.currentTarget.value);
              }}
              onMouseDown={() => {
                if (document.activeElement !== addressRef.current) return;
                if (!ensureAddressSession()) return;
                const value = addressRef.current?.value ?? '';
                typedPrefix.current = value;
                runOmniboxQuery(value, true);
              }}
              onFocus={onAddressFocus}
              onBlur={onAddressBlur}
              onKeyDown={onAddressKeyDown}
              onContextMenu={(event) => {
                event.preventDefault();
                const input = addressRef.current;
                if (input && document.activeElement !== input) input.focus();
                void api
                  .omniboxContextMenu({ x: event.clientX, y: event.clientY })
                  .catch((error) => showError(errorText(error)));
              }}
            />
            {zoomChip.visible && (
              <Popover
                open={openPopover === 'zoom'}
                onOpenChange={(open) => onPopoverOpenChange('zoom', open)}
                trigger={['click']}
                placement="bottomRight"
                content={
                  <div className="zoom-popover">
                    <button type="button" onClick={() => changeZoom(-0.5)}>
                      {t('shell.menuZoomOut')}
                    </button>
                    <button type="button" onClick={() => resetZoom()}>
                      {t('shell.menuZoomReset', { percent: zoom?.percent ?? 100 })}
                    </button>
                    <button type="button" onClick={() => changeZoom(0.5)}>
                      {t('shell.menuZoomIn')}
                    </button>
                  </div>
                }
              >
                <button
                  id="zoom-chip"
                  type="button"
                  className="zoom-chip"
                  title={t('shell.zoomChipAria', { percent: zoom?.percent ?? 100 })}
                  aria-label={t('shell.zoomChipAria', { percent: zoom?.percent ?? 100 })}
                >
                  {zoomChip.label}
                </button>
              </Popover>
            )}
            {permissionBadgeCount > 0 && (
              <button
                id="permission-badge"
                type="button"
                className="permission-badge"
                title={t('shell.permissionBadgeAria', { count: permissionBadgeCount })}
                aria-label={t('shell.permissionBadgeAria', { count: permissionBadgeCount })}
                onClick={() => void api.permissionBubbleOpen()}
              >
                {permissionBadgeIcon(activePermissionRequests[0]?.permission)}
                <span className="permission-badge-count">{permissionBadgeCount}</span>
              </button>
            )}
          </div>
          {findOpen && (
            <div id="find-bar" className="find-bar">
              <input
                id="find-input"
                ref={findInputRef}
                spellCheck={false}
                placeholder={t('shell.findPlaceholder')}
                value={findQuery}
                onChange={(event) => changeFind(event.target.value)}
                onKeyDown={onFindKeyDown}
              />
              <span id="find-count" className="muted">
                {findCount}
              </span>
              <button
                id="find-prev"
                title={t('shell.previous')}
                aria-label={t('shell.previous')}
                onClick={() => {
                  if (findQuery) {
                    api.findPrevious(findQuery).catch((err) => showError(errorText(err)));
                  }
                }}
              >
                <UpOutlined aria-hidden="true" />
              </button>
              <button
                id="find-next"
                title={t('shell.next')}
                aria-label={t('shell.next')}
                onClick={() => runFind(false, findQuery)}
              >
                <DownOutlined aria-hidden="true" />
              </button>
              <button
                id="find-close"
                title={t('common.close')}
                aria-label={t('shell.findClose')}
                onClick={closeFindBar}
              >
                <CloseOutlined aria-hidden="true" />
              </button>
            </div>
          )}
          {!activeTabInternal && (
            <div className="panel-toggles">
              <button
                id="toggle-capture"
                type="button"
                title={
                  capturingActiveTab
                    ? t('shell.capturingPanelToggle')
                    : t('shell.toggleCapturePanel')
                }
                aria-label={t('shell.toggleCaptureAria')}
                aria-pressed={panels.captureOpen}
                className={
                  [panels.captureOpen ? 'active' : '', capturingActiveTab ? 'capturing' : '']
                    .filter(Boolean)
                    .join(' ') || undefined
                }
                onClick={() => void togglePanel('capture')}
              >
                <span className="capture-dot" aria-hidden="true" />
                {captureRipples.map((id) => (
                  <span className="capture-ripple" key={id} aria-hidden="true" />
                ))}
              </button>
            </div>
          )}
          <button
            id="more"
            type="button"
            title={t('shell.moreTools')}
            aria-label={t('shell.moreTools')}
            aria-haspopup="menu"
            aria-expanded={openPopover === 'tools'}
            onClick={() => (openPopover === 'tools' ? closeToolsMenu() : openToolsMenu())}
          >
            <MoreOutlined aria-hidden="true" />
          </button>
        </div>
      </header>

      {backendNoticeVisible && (
        <div id="backend-notice" className="backend-notice-band" role="alert" aria-live="assertive">
          <BackendNotice state={backendState!} onRestart={restartBackend} />
        </div>
      )}

      <p
        id="error"
        className="error shell-error"
        hidden={!errorMessage}
        title={errorMessage || undefined}
      >
        {errorMessage}
      </p>

      {modal && (
        <div id="modal-layer" className="modal-layer">
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <h2 id="modal-title">{modal.title}</h2>
            <p id="modal-body" className="muted">
              {modal.body}
            </p>
            <div className="modal-actions">
              <button id="modal-deny" onClick={() => void respond(false)}>
                {modal.deny}
              </button>
              <button id="modal-allow" onClick={() => void respond(true)}>
                {modal.allow}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
