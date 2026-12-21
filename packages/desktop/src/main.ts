import {
  app,
  BaseWindow,
  View,
  WebContentsView,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  net,
  nativeImage,
  nativeTheme,
  protocol,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import type {
  ContextMenuParams,
  Event as ElectronEvent,
  Input as ElectronInput,
  InputEvent as ElectronInputEvent,
  IpcMainInvokeEvent,
  MenuItemConstructorOptions,
  NativeImage,
  Session,
  WebContents,
  WebFrameMain,
} from 'electron';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import {
  computeCapturePanel,
  computeLayout,
  computeOmniboxOverlayRect,
  computePermissionBubbleRect,
  computeToolsMenuRect,
  normalizeCapturePanelWidth,
  OMNIBOX_MAX_ROWS,
  resolveChatDock,
} from './window/layout';
import { computeGlassRegions } from './window/glass-regions';
import {
  createGlassController,
  glassTint,
  probeGlassSupport,
  resolveGlassState,
  resolveGlassStyle,
  type GlassRegionController,
} from './window/glass';
import {
  loadWindowState,
  resolveWindowBounds,
  saveWindowState,
  type WindowBounds,
  type WindowState,
} from './window/window-state';
import {
  EVENTS,
  IPC,
  isSearchEngineId,
  normalizeNavigationUrl,
  normalizeToolsMenuAction,
  normalizeToolsMenuStateInput,
  sanitizeHoverPreviewInput,
  type AgentConfigResult,
  type AgentConfigSnapshot,
  type AgentProviderDraft,
  type AgentProviderStatus,
  type AgentProviderSummary,
  type AgentProviderTestResult,
  type AgentProviderUnavailableReason,
  type AgentWorkspacePickResult,
  type AppPreferences,
  type AutomationEventPayload,
  type AutomationTask,
  type BrowserTabState,
  type ChatPermissionMode,
  type ChatSelection,
  type ConfirmRequestState,
  type CopilotAction,
  type CopilotModelOption,
  type CopilotState,
  type DiagnosticsReport,
  type GlassBackend,
  type GlassState,
  type KeychainAutofillLabels,
  type KeychainAutofillState,
  type KeychainFillListResult,
  type KeychainFillResult,
  type OmniboxRect,
  type OmniboxResults,
  type OmniboxSuggestion,
  type PanelState,
  type IpcResult,
  type NavigationState,
  type PermissionBubbleState,
  type PermissionQueueSnapshot,
  type PermissionRequestState,
  type SessionInfo,
  type TabActionResult,
  type TabsState,
  type ThemeMode,
  type ToolsMenuAction,
  type ToolsMenuSnapshot,
  type ToolCatalogSnapshot,
  type SkillCatalog,
  type ZoomState,
  type WindowChromeState,
} from './ipc/contract';
import { isChatSenderTrusted } from './ipc/sender-gate';
import { BrowserTabModel, canCloseTab } from './browser/tab-model';
import { resolveTabTitle } from './browser/tab-title';
import { ReopenStack } from './browser/reopen-stack';
import { FaviconCache, pickFaviconCandidate } from './browser/favicon';
import { createTabIdentityIpcHandlers } from './browser/tab-identity-ipc';
import { permissionInputAction, resolvePermissionBubbleView } from './browser/permission-bubble';
import { isPageUserInput, omniboxFocusAction } from './browser/omnibox-session';
import { normalizePasteAndGo } from './browser/omnibox-menu';
import { mergeNavigationState, navigationStateChanged } from './browser/navigation-state';
import { fetchFaviconDataUrl } from './browser/favicon-fetch';
import {
  isHttpUrl,
  isValidSearchTemplate,
  resolveOmniboxInput,
  type OmniboxTarget,
} from './browser/omnibox';
import { rankOmniboxSuggestions, type OmniboxTabCandidate } from './browser/omnibox-suggestions';
import { loadNativeOmnibox, type NativeOmniboxAddon } from './browser/native-omnibox';
import { HistoryStore, type HistoryEntry } from './browser/history-store';
import {
  DEFAULT_SEARCH_ENGINE,
  normalizeSearchEngine,
  searchTemplateFor,
} from './browser/search-engines';
import {
  INTERNAL_ROUTES,
  INTERNAL_ROUTE_IDS,
  START_ROUTE_URL,
  canonicalTroveUrl,
  internalRouteForUrl,
  isTroveUrl,
  type InternalRouteId,
} from './browser/internal-routes';
import {
  parseBrowserSession,
  serializeBrowserSession,
  type BrowserSessionEntry,
  type BrowserSessionState,
} from './browser/session-store';
import { registerMediaProtocol, resolveMediaPath } from './media-protocol';
import { registerTroveProtocol } from './trove-protocol';
import { setupAutoUpdates, stopAutoUpdates } from './updates';
import {
  agentPartitionFor,
  createIsolatedId,
  isAgentProfile,
  SHARED_PARTITION,
  type AgentProfile,
} from './session/profiles';
import { CaptureManager } from './capture/capture-manager';
import { FileCaptureSink, VfsCaptureSink } from './capture/sink';
import { FfmpegMuxer } from './capture/mux';
import { createLocalCaptureTarget } from './capture/local-target';
import { buildHoverPreviewHtml } from './capture/hover-preview';
import { installPortraitViewer } from './capture/portrait-viewer';
import {
  buildPointerMediaScript,
  pickPointerMedia,
  type PointerMediaProbe,
} from './capture/pointer-media';
import type { CaptureTarget } from './capture/target';
import { BackendManager } from './backend';
import { AgentRunStore } from './agent/run-store';
import { AgentRunManager } from './agent/run-manager';
import { isTerminalRunStatus } from './agent/types';
import { parseProviderSavePayload } from './agent/providers/draft';
import { ChatStore } from './copilot/chat-store';
import { CopilotManager } from './copilot/copilot-manager';
import { CopilotApprovalBroker, parseApprovalResolution } from './copilot/copilot-approval-broker';
import { AutomationTaskStore } from './automation/task-store';
import { AutomationService } from './automation/service';
import { AutomationScheduler } from './automation/scheduler';
import { createAutomationIpcHandlers } from './automation/ipc';
import { automationToolApproval } from './automation/approval';
import { AUTOMATION_SEED_VERSION, ensureDefaultMediaAutomations } from './automation/defaults';
import {
  AGENT_TOOL_SURFACE_NAMES,
  filterEnabledTools,
  PRESET_TOOL_NAMES,
} from './agent/tools/catalog';
import { createToolCatalogIpcHandlers } from './tool-catalog/ipc';
import { loadElectronDatabaseConstructor } from './agent/native';
import { PiAgentHost } from './agent/pi/host';
import { createElectronPiWorkerTransport } from './agent/pi/electron-transport';
import { buildCaptureAgentPrompt, buildCopilotPrompt } from './agent/pi/prompt';
import { DEFAULT_PI_TOOLS } from './agent/pi/tools';
import {
  AgentProviderConfigStore,
  DEFAULT_CLOUD_CONSENT_SCOPE,
  DEFAULT_PI_AGENT_MODEL,
  PI_PROVIDER_API_KEY_ENV,
  isLocalBaseUrl,
  providerRequiresConsent,
  type AgentProvider,
  type AgentProviderSettings,
  type ChatPersonality,
} from './agent/providers/config';
import { appearsVisionModel, resolveTaskVisionTarget } from './agent/providers/vision';
import {
  deleteProviderSecret,
  readProviderSecret,
  writeProviderSecret,
} from './agent/providers/keychain';
import { isOllamaModelAvailable } from './agent/providers/ollama';
import {
  createWorkspaceTools,
  loadWorkspaceContext,
  resolveWorkspaceDir,
  defaultWorkspaceDir,
  READ_ONLY_WORKSPACE_TOOL_MANIFESTS,
} from './agent/workspace';
import { loadWorkspaceSkills, type WorkspaceSkill } from './agent/skills';
import {
  filterEnabledSkills,
  listSkillCatalog,
  sanitizeDisabledSkillNames,
} from './skills/manager';
import { createSkillsIpcHandlers } from './skills/ipc';
import { RuleBasedAgentDriver } from './agent/rule-driver';
import { FallbackAgentDriver } from './agent/fallback-driver';
import { SignInMonitor } from './agent/sign-in';
import { AgentDockIndicator, type DockAdapter } from './agent/dock-indicator';
import { isTransientNavigationError } from './agent/errors';
import { PageFailureTracker, retryWithBackoff } from './agent/retry';
import { AgentPolicy, AgentPolicyStore, DEFAULT_AGENT_POLICY_SETTINGS } from './agent/policy';
import { createBrowserTools } from './agent/tools/browser-tools';
import { createTabTools, type TabToolInfo } from './agent/tools/tab-tools';
import { createWebContentsBrowserPage } from './agent/tools/web-contents-page';
import { createMediaTools, PROCESS_MEDIA_TOOL_MANIFEST } from './agent/tools/media-tools';
import { createWebContentsMediaPage } from './agent/tools/web-contents-media-page';
import { createWebContentsSignInPage } from './agent/tools/web-contents-signin-page';
import type { CaptureHoverPreviewInput, MediaCandidate } from './capture/types';
import { redactText } from './diagnostics/redact';
import {
  configureCrashLog,
  crashLogDir,
  currentLogFile,
  readRecentErrors,
  writeCrashLog,
  writeErrorCrash,
} from './diagnostics/crash-log';
import {
  createCrashGuard,
  firstStackFrames,
  type CrashDetails,
  type CrashPhase,
} from './diagnostics/crash-guard';
import { wireContentsUnresponsive, wireRendererGone } from './diagnostics/renderer-recovery';
import {
  contentWebPreferences,
  hardenChromeView,
  hardenContentView,
  hardenWebSession,
} from './security';
import {
  createMemoryPermissionStore,
  isKnownPermission,
  isStorableOrigin,
  PermissionQueue,
  sanitizeSitePermissions,
  type PermissionDecisionStore,
} from './permissions';
import { ChatWindowHost, type ChatPresentation } from './chat-host/chat-window';
import { windowOrderBackend } from './window/window-order';
import { isLiveWindow, isViewAttachedTo, runTeardownStep } from './window/teardown';
import { installApplicationMenu } from './menu';
import { getNativeLocale, nt, setNativeLocale } from './native-i18n';
import { localeFromHost, type MessageKey } from 'i18n';
import { AccountIndex } from './credentials/account-index';
import { parseHttpsHost, keychainServersForHost } from './credentials/host-match';
import { keychainFillEligible, mergeAccountCandidates } from './credentials/menu';
import { resolveKeychainRequest } from './credentials/request-gate';
import {
  keychainAutofillAvailable,
  readInternetPassword,
  type KeychainFailureReason,
} from './credentials/keychain';
import { executeCredentialFill, probeFormUsername } from './credentials/fill';
import { prepareDesktopUserData, resolveDesktopProfile } from './profile';

const DESKTOP_PROFILE = resolveDesktopProfile({ env: process.env, isPackaged: app.isPackaged });
// Propagate the resolved profile to every later consumer in this process and
// to spawned children. A packaged host may open production data.
process.env.BMR_PROFILE = DESKTOP_PROFILE.profile;
process.env.BMR_HOME = DESKTOP_PROFILE.dataHomePath;
process.env.BMR_ALLOW_REAL_DATA = '1';
prepareDesktopUserData(DESKTOP_PROFILE);
app.setName(DESKTOP_PROFILE.appName);
app.setPath('userData', DESKTOP_PROFILE.paths.userDataPath);

const APP_DISPLAY_NAME = DESKTOP_PROFILE.appName;

configureCrashLog({
  dir: path.join(DESKTOP_PROFILE.paths.userDataPath, 'logs'),
  profile: DESKTOP_PROFILE.profile,
  version: app.getVersion(),
});

// Flipped once app.whenReady() has completed; startup failures keep the
// conventional fail-fast exit instead of the keep-alive runtime path.
let mainPhase: CrashPhase = 'startup';

const crashGuard = createCrashGuard({
  record: ({ message, stack, fatal }) =>
    writeCrashLog({
      level: fatal ? 'fatal' : 'err',
      process: 'main',
      message,
      stack,
    }),
  notify: showCrashDialog,
  requestExit: (fatalPattern) => {
    if (!fatalPattern) {
      app.exit(1);
      return;
    }
    try {
      saveBrowserSessionNow();
      saveWindowStateNow();
    } catch (error) {
      writeErrorCrash('main', 'err', error);
    }
    app.quit();
  },
  logPath: () => currentLogFile(),
});

process.on('uncaughtException', (error) => crashGuard.uncaughtException(error, mainPhase));
process.on('unhandledRejection', (reason) => crashGuard.unhandledRejection(reason));

/**
 * Deduped, copyable crash dialog. Any failure here falls back to log-only so
 * the reporting surface can never mask the crash itself.
 */
function showCrashDialog(details: CrashDetails): void {
  const frames = firstStackFrames(details.stack);
  const detail = [
    details.message,
    frames ? `\n${frames}` : '',
    details.logPath ? `\n${nt('crash.logLocation')}\n${details.logPath}` : '',
  ].join('');
  const options: Electron.MessageBoxOptions = {
    type: 'error',
    title: nt('crash.dialogTitle'),
    message: nt('crash.dialogMessage'),
    detail,
    buttons: [nt('crash.copyDetails'), nt('crash.dismiss')],
    defaultId: 0,
    noLink: true,
  };
  try {
    // On macOS an app-modal async dialog (no parent) still runs a nested
    // modal loop that blocks the main thread, defeating keep-alive. Attaching
    // the dialog to the window presents it as a non-blocking sheet.
    const result = win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
    void result.then(({ response }) => {
      if (response !== 0) return;
      try {
        clipboard.writeText(
          [details.message, details.stack ?? '', details.logPath ?? ''].join('\n')
        );
      } catch {
        // Clipboard unavailable; the crash log still holds the record.
      }
    });
  } catch {
    console.error('[crash] dialog unavailable; record written to', details.logPath ?? 'console');
  }
}

/**
 * Snapshot for the settings diagnostics panel and the clipboard copy.
 * Recent errors come from the redacting crash-log sink, so the payload
 * never carries credentials or media contents.
 */
function buildDiagnosticsReport(): DiagnosticsReport {
  const backend = backendManager?.getState() ?? null;
  return {
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? 'unknown',
    nodeVersion: process.versions.node ?? 'unknown',
    chromiumVersion: process.versions.chrome ?? 'unknown',
    profile: DESKTOP_PROFILE.profile,
    dataHomePath: DESKTOP_PROFILE.dataHomePath,
    userDataPath: DESKTOP_PROFILE.paths.userDataPath,
    logDir: crashLogDir(),
    workspacePath: backend?.workspacePath ?? null,
    backend,
    recentErrors: readRecentErrors(50),
  };
}

const APP_ROOT = path.join(__dirname, '..');
const UI_DIR = path.join(APP_ROOT, 'renderer', 'ui');
const UI_PAGES_DIR = path.join(UI_DIR, 'pages');
const RENDERER_PAGE = 'index.html';
const CAPTURE_PANEL_PAGE = 'capture.html';
const OMNIBOX_PAGE = 'omnibox.html';
const PERMISSION_BUBBLE_PAGE = 'permission-bubble.html';
const TOOLS_MENU_PAGE = 'tools-menu.html';
const CHAT_PAGE = 'chat.html';
const START_PAGE = 'static/start.html';
const ERROR_PAGE = 'static/error.html';
const BACKEND_WS_PORT = backendPort('CAPTURE_BACKEND_WS_PORT', DESKTOP_PROFILE.ports.ws);
const BACKEND_HTTP_PORT = backendPort('CAPTURE_BACKEND_HTTP_PORT', DESKTOP_PROFILE.ports.http);
const CUSTOM_TITLEBAR = process.platform === 'darwin';

/**
 * Unpackaged runs may move the backend ports so acceptance checks can start an
 * isolated backend without colliding with a developer instance. Packaged
 * builds always use the fixed ports.
 */
function backendPort(envKey: string, fallback: number): number {
  if (app.isPackaged) return fallback;
  const value = Number.parseInt(process.env[envKey] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Development UI server. Only honoured in an unpackaged run with an explicit
 * environment switch so packaged builds can never depend on a dev server.
 */
function uiDevServerUrl(): string | null {
  if (app.isPackaged) return null;
  const raw = process.env.CAPTURE_UI_DEV_SERVER?.trim();
  return raw ? raw.replace(/\/+$/, '') : null;
}

/** Session restore must not resurrect a dev-server page in a normal run. */
function isUiDevUrl(url: string): boolean {
  return /^(?:https?|ws):\/\/(?:127\.0\.0\.1|localhost):5173(?:\/|$)/.test(url);
}

function uiPageFile(relative: string): string {
  return path.join(UI_PAGES_DIR, relative);
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char
  );
}

async function loadDevErrorPage(
  contents: WebContents,
  target: string,
  error: unknown
): Promise<void> {
  const html = `<!doctype html><meta charset="utf-8"><title>UI dev server unavailable</title>
<style>:root{color-scheme:light dark}body{background:#EFEFEE;color:#34322E}p{color:#5E5C57}pre{color:#DC2626}@media (prefers-color-scheme:dark){body{background:#111;color:#E8E8E8}p{color:#9AA0A6}pre{color:#FF7B72}}</style>
<body style="font:14px/1.6 -apple-system,BlinkMacSystemFont,sans-serif;padding:32px">
<h1 style="font-size:20px">UI dev server unavailable</h1>
<p>Could not load <code>${escapeHtml(target)}</code>.</p>
<pre style="white-space:pre-wrap">${escapeHtml(String(error))}</pre>
<p style="color:#9aa0a6">Start it with <code>pnpm dev</code> or unset <code>CAPTURE_UI_DEV_SERVER</code>.</p>
</body>`;
  await contents
    .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    .catch(() => undefined);
}

/** Static HTML pages cannot import the catalog, so they receive the locale. */
function staticPageLocale(relative: string): string | null {
  return relative === START_PAGE ? getNativeLocale() : null;
}

function uiPageUrl(relative: string): string {
  const dev = uiDevServerUrl();
  const base = dev ? `${dev}/pages/${relative}` : pathToFileURL(uiPageFile(relative)).href;
  const locale = staticPageLocale(relative);
  return locale ? `${base}?locale=${encodeURIComponent(locale)}` : base;
}

async function loadUiPage(contents: WebContents, relative: string): Promise<void> {
  const dev = uiDevServerUrl();
  const locale = staticPageLocale(relative);
  if (!dev) {
    await contents.loadFile(uiPageFile(relative), locale ? { query: { locale } } : undefined);
    return;
  }
  const target = uiPageUrl(relative);
  try {
    await contents.loadURL(target);
  } catch (error) {
    await loadDevErrorPage(contents, target, error);
    throw error;
  }
}

async function loadErrorPage(contents: WebContents, url: string, error: string): Promise<void> {
  const locale = getNativeLocale();
  const dev = uiDevServerUrl();
  if (dev) {
    const target = new URL(`${dev}/pages/${ERROR_PAGE}`);
    target.searchParams.set('url', url);
    target.searchParams.set('error', error);
    target.searchParams.set('locale', locale);
    await contents.loadURL(target.href);
    return;
  }
  await contents.loadFile(uiPageFile(ERROR_PAGE), { query: { url, error, locale } });
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
      corsEnabled: true,
    },
  },
  {
    scheme: 'trove',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

// Chromium's own UI language follows the host. Interface copy is resolved from
// persisted configuration in the renderer, which pushes the result back here.
app.commandLine.appendSwitch('lang', localeFromHost(app.getLocale()) === 'en' ? 'en-US' : 'zh-CN');

let win: BaseWindow | null = null;
let backdropView: View | null = null;
let chromeView: WebContentsView | null = null;
let captureView: WebContentsView | null = null;
let captureViewAttached = false;
let hoverPreviewView: WebContentsView | null = null;
let hoverPreviewSession: Session | null = null;
let hoverPreviewHtml = '';
let omniboxView: WebContentsView | null = null;
let omniboxViewAttached = false;
let permissionBubbleView: WebContentsView | null = null;
let permissionBubbleAttached = false;
let permissionBubbleReady = false;
let permissionBubbleAnchor: OmniboxRect | null = null;
let permissionBubbleHeight = 0;
let permissionBubbleDismissedId: string | null = null;
let permissionBubbleForcedId: string | null = null;
let permissionBubbleStateKey = '';
let permissionAddressFocused = false;
let permissionInputGuard: {
  contents: WebContents;
  keyHandler: (event: ElectronEvent, input: ElectronInput) => void;
  pointerHandler: (event: ElectronEvent, input: ElectronInputEvent) => void;
} | null = null;
const permissionRequestsByPartition = new Map<string, PermissionRequestState[]>();
let chatSidecar: ChatWindowHost | null = null;
let mainGlass: GlassRegionController | null = null;
const glassSupport = probeGlassSupport();
let omniboxReady = false;
let omniboxRect: OmniboxRect | null = null;
let omniboxSuggestions: OmniboxSuggestion[] = [];
let nativeOmnibox: NativeOmniboxAddon | null = null;
let omniboxStripId: number | null = null;
let omniboxNativeShown = false;
let omniboxInline: string | null = null;
let omniboxSelectedIndex = -1;
let lastOmniboxQuery = '';
let historyStore: HistoryStore | null = null;
let lastPageTabId: string | null = null;
let lastWebTabId: string | null = null;
let agentRunTargetTabId: string | null = null;
let ipcRegistered = false;
let captureManager: CaptureManager | null = null;
const capturingTabs = new Set<string>();
let chromePopoverOpen = false;
let toolsMenuView: WebContentsView | null = null;
let toolsMenuViewAttached = false;
let toolsMenuReady = false;
let toolsMenuOpen = false;
let toolsMenuSnapshot: ToolsMenuSnapshot | null = null;
let toolsMenuInputGuard: {
  contents: WebContents;
  keyHandler: (event: ElectronEvent, input: ElectronInput) => void;
  pointerHandler: (event: ElectronEvent, input: ElectronInputEvent) => void;
} | null = null;

/**
 * Install (or refresh labels of) the in-page portrait viewer sentinel in a
 * browsing tab. The script is idempotent and dormant until the user hovers
 * eligible portrait media, so it is safe to install on every http(s) page.
 */
function installPortraitViewerTab(tab: TabRuntime): void {
  if (tab.kind !== 'page' || tab.loadingErrorPage) return;
  const contents = tab.view.webContents;
  if (contents.isDestroyed()) return;
  const url = contents.getURL();
  if (!url.startsWith('http://') && !url.startsWith('https://')) return;
  installPortraitViewer(contents, {
    entry: nt('viewer.rotateEntry'),
    exit: nt('viewer.exitImmersive'),
  });
}

function captureTabIdFrom(raw: unknown): string | null {
  if (raw === undefined || raw === null) return activeTab()?.id ?? null;
  if (typeof raw !== 'string' || !tabById(raw)) return null;
  return raw;
}

function captureTargetForTab(tabId: string): CaptureTarget | null {
  const tab = tabById(tabId);
  if (!tab || tab.kind !== 'page') return null;
  return createLocalCaptureTarget(tab.view.webContents, 'page');
}

async function syncCaptureConfigFromApp(): Promise<void> {
  const client = backendManager?.client;
  if (!client || !captureManager) return;
  try {
    const response = await client.request<Record<string, unknown>>('getConfig');
    const config = response.success ? response.data : null;
    if (!config) return;
    captureManager.setCaptureVideos(config.captureVideos !== false);
    const types = Array.isArray(config.enabledVideoTypes)
      ? config.enabledVideoTypes.filter((item): item is string => typeof item === 'string')
      : [];
    if (types.length > 0) captureManager.setEnabledVideoTypes(types);
    const rawByHost = config.videoCaptureByHost;
    const byHost: Record<string, { mode: 'buffer-only' | 're-download'; fillGaps: boolean }> = {};
    if (rawByHost && typeof rawByHost === 'object' && !Array.isArray(rawByHost)) {
      for (const [host, rawEntry] of Object.entries(rawByHost as Record<string, unknown>)) {
        if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
        const entry = rawEntry as Record<string, unknown>;
        if (entry.mode !== 'buffer-only' && entry.mode !== 're-download') continue;
        byHost[host] = { mode: entry.mode, fillGaps: entry.fillGaps === true };
      }
    }
    captureManager.setVideoCaptureByHost(byHost);
    captureManager.setSizeLimits({
      maxImageBytes: typeof config.maxFileSize === 'number' ? config.maxFileSize : undefined,
      maxVideoBytes: typeof config.maxVideoSize === 'number' ? config.maxVideoSize : undefined,
    });
  } catch {
    // Backend config is best-effort; defaults remain in place.
  }
}

let backendManager: BackendManager | null = null;
let agentProfile: AgentProfile = 'shared';
let agentPartition = SHARED_PARTITION;
let quitting = false;
// Set as the first act of will-quit: async WebContents teardown events may still
// arrive afterwards, and the stores they read are already closed by then.
let publishQuiesced = false;
let agentRunStore: AgentRunStore | null = null;
let agentRunManager: AgentRunManager | null = null;
let chatStore: ChatStore | null = null;
let copilotManager: CopilotManager | null = null;
let approvalBroker: CopilotApprovalBroker | null = null;
let automationTaskStore: AutomationTaskStore | null = null;
let automationService: AutomationService | null = null;
let automationScheduler: AutomationScheduler | null = null;
let agentProviderStore: AgentProviderConfigStore | null = null;
const providerSecretCache = new Map<string, string>();
const localProviderReachable = new Map<string, boolean>();
let legacyChatModel: string | null = null;
let workspaceRootCache: { configured: string | null; root: string } | null = null;
let agentHost: PiAgentHost | null = null;
let signInMonitor: SignInMonitor | null = null;
let agentProviderStatus: AgentProviderStatus | null = null;
let agentProviderSettings: AgentProviderSettings | null = null;
let providerCheckTimer: NodeJS.Timeout | null = null;
let providerChecking = false;
let agentUsingFallback = false;
let dockIndicator: AgentDockIndicator | null = null;
let appPreferences: AppPreferences = {
  launchAtLogin: false,
  chatOpen: true,
  activeChatThread: null,
  chatSelection: null,
  chatPermissionMode: 'auto',
  captureOpen: false,
  capturePanelWidth: 320,
  searchEngine: DEFAULT_SEARCH_ENGINE,
  themeMode: 'system',
  language: null,
  keychainAutofill: false,
  disabledTools: [],
  disabledSkills: [],
  automationSeedVersion: 0,
  sitePermissions: [],
};
let panelState: PanelState = { chatOpen: true, captureOpen: false, chatDock: 'off' };
let bootThemeResolved: ResolvedTheme = 'dark';
let tray: Tray | null = null;

interface TabRuntime {
  id: string;
  kind: 'page' | 'internal';
  /** Route id for known internal pages; null for page tabs and unknown trove hosts. */
  route: InternalRouteId | null;
  owner: 'user' | 'agent';
  partition: string;
  view: WebContentsView;
  error: string | null;
  loadingErrorPage: boolean;
  lastFailedUrl: string;
  lastUrl: string;
  recovering: boolean;
  faviconUrl: string | null;
  audible: boolean;
  muted: boolean;
  secure: boolean;
  pendingUrl: string | null;
}

const tabModel = new BrowserTabModel();
const tabRuntime = new Map<string, TabRuntime>();
const faviconCache = new FaviconCache(fetchFaviconDataUrl);
const reopenStack = new ReopenStack();
let accountIndex: AccountIndex | null = null;

function credentialsIndex(): AccountIndex {
  if (!accountIndex) {
    accountIndex = new AccountIndex(
      path.join(app.getPath('userData'), 'keychain-autofill-index.json')
    );
  }
  return accountIndex;
}

const KEYCHAIN_TEST_PATH =
  DESKTOP_PROFILE.profile === 'production' ? null : process.env.TROVE_KEYCHAIN_PATH?.trim() || null;

function readKeychainCredential(
  server: string,
  account: string
): ReturnType<typeof readInternetPassword> {
  return readInternetPassword({ server, account, keychainPath: KEYCHAIN_TEST_PATH ?? undefined });
}
let sessionReady = false;
let sessionSaveTimer: NodeJS.Timeout | null = null;
let rememberedWindowState: WindowState | null = null;
let lastNormalBounds: WindowBounds | null = null;
let windowStateSaveTimer: NodeJS.Timeout | null = null;

let state: NavigationState = {
  url: 'about:blank',
  title: APP_DISPLAY_NAME,
  loading: false,
  loadProgress: 0,
  canGoBack: false,
  canGoForward: false,
  error: null,
  view: 'page',
};

function tabById(id: string): TabRuntime | null {
  return tabRuntime.get(id) ?? null;
}

function activeTab(): TabRuntime | null {
  const id = tabModel.activeId;
  return id ? tabById(id) : null;
}

function activeContent(): WebContentsView | null {
  return activeTab()?.view ?? null;
}

function isActiveTab(tab: TabRuntime): boolean {
  return tabModel.activeId === tab.id;
}

function activeTabIsPage(): boolean {
  return activeTab()?.kind === 'page';
}

function activeTabIsInternal(): boolean {
  return activeTab()?.kind === 'internal';
}

function pageTabs(): TabRuntime[] {
  return tabModel
    .list()
    .map((record) => tabById(record.id))
    .filter((tab): tab is TabRuntime => Boolean(tab));
}

function webTabs(): TabRuntime[] {
  return pageTabs().filter((tab) => tab.kind === 'page');
}

function activePageTab(): TabRuntime | null {
  const current = activeTab();
  if (current?.kind === 'page') return current;
  const last = lastWebTabId ? tabById(lastWebTabId) : null;
  if (last?.kind === 'page') return last;
  return webTabs()[0] ?? null;
}

function resolveToolTab(tabId?: string | null): TabRuntime | null {
  if (tabId) {
    const tab = tabById(tabId);
    return tab?.kind === 'page' ? tab : null;
  }
  return activePageTab();
}

function tabToolInfo(tab: TabRuntime): TabToolInfo {
  return {
    id: tab.id,
    kind: tab.kind,
    route: tab.route,
    title:
      tab.view.webContents.getTitle() ||
      (tab.lastUrl ? nt('native.tab.newTab') : nt('native.tab.blank')),
    url: tab.loadingErrorPage ? tab.lastFailedUrl : tab.view.webContents.getURL(),
    active: isActiveTab(tab),
    owner: tab.owner,
    loading: tab.view.webContents.isLoading(),
    error: tab.error,
    closable: tabClosable(tab),
  };
}

function displayUrl(contents: { getURL(): string }): string {
  const url = contents.getURL();
  return !url || url.startsWith('file://') || isUiDevUrl(url) ? 'about:blank' : url;
}

/**
 * `http:` is the only scheme a tab is explicitly warned about. Non-web schemes
 * (the built-in start page, about:blank) are not presented as insecure because
 * they are not remote origins.
 */
function isSecurePageUrl(url: string): boolean {
  try {
    const protocol = new URL(url).protocol;
    return protocol !== 'http:';
  } catch {
    return true;
  }
}

function isBlankTab(tab: TabRuntime): boolean {
  if (tab.kind === 'internal') return tab.route === 'start';
  return !tab.loadingErrorPage && displayUrl(tab.view.webContents) === 'about:blank';
}

function tabClosable(tab: TabRuntime): boolean {
  return canCloseTab(tabModel.get(tab.id), tabModel.pageCount(), isBlankTab(tab));
}

function publishState(patch: Partial<NavigationState>): void {
  if (publishQuiesced) return;
  const next = mergeNavigationState(state, patch);
  if (!navigationStateChanged(state, next)) return;
  state = next;
  chromeView?.webContents.send(EVENTS.state, state);
  publishTabs();
}

function internalUrlForTab(tab: TabRuntime): string {
  try {
    const raw = displayUrl(tab.view.webContents);
    return (canonicalTroveUrl(raw) ?? raw) || tab.lastUrl;
  } catch {
    return tab.lastUrl;
  }
}

function internalTitleFor(tab: TabRuntime): string {
  const url = internalUrlForTab(tab);
  const route = tab.route ?? internalRouteForUrl(url)?.id ?? null;
  if (route) return nt(INTERNAL_ROUTES[route].titleKey);
  try {
    return new URL(url).hostname || nt('nav.start');
  } catch {
    return nt('nav.start');
  }
}

function tabState(): TabsState {
  const activeId = tabModel.activeId;
  const tabs: BrowserTabState[] = [];
  for (const record of tabModel.list()) {
    const runtime = tabById(record.id);
    if (!runtime) continue;
    const contents = runtime.view.webContents;
    const internal = runtime.kind === 'internal';
    const url = internal
      ? internalUrlForTab(runtime)
      : runtime.loadingErrorPage
        ? runtime.lastFailedUrl
        : displayUrl(contents);
    tabs.push({
      id: record.id,
      kind: runtime.kind,
      route: internal ? (runtime.route ?? internalRouteForUrl(url)?.id ?? null) : null,
      title: internal
        ? internalTitleFor(runtime)
        : resolveTabTitle(contents.getTitle(), url, nt('native.tab.newTab')),
      url,
      loading: contents.isLoading(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      error: runtime.error,
      active: record.id === activeId,
      closable: tabClosable(runtime),
      owner: runtime.owner,
      capturing: internal
        ? false
        : capturingTabs.has(record.id) || (captureManager?.isCapturing(record.id) ?? false),
      faviconUrl: internal ? null : runtime.faviconUrl,
      audible: runtime.audible,
      muted: runtime.muted,
      secure: internal ? true : isSecurePageUrl(url),
      pendingUrl: internal ? null : runtime.pendingUrl,
    });
  }
  return { tabs, activeTabId: activeId };
}

function publishTabs(): TabsState {
  if (publishQuiesced) return { tabs: [], activeTabId: null };
  const tabs = tabState();
  // The capture panel and internal pages mirror the shell's active tab too;
  // chromeView-only delivery leaves their feeds stale after tab switches.
  broadcastToUi(EVENTS.tabs, tabs);
  if (chatStore) broadcastCopilot();
  if (sessionReady) scheduleBrowserSessionSave();
  return tabs;
}

function browserSessionPath(): string {
  return path.join(app.getPath('userData'), 'browser-session.json');
}

function loadBrowserSession(): BrowserSessionState | null {
  try {
    const raw = fs.readFileSync(browserSessionPath(), 'utf8');
    return parseBrowserSession(JSON.parse(raw));
  } catch {
    return null;
  }
}

function pageUrlForSession(tab: TabRuntime): string | null {
  const url = tab.loadingErrorPage
    ? tab.lastFailedUrl
    : tab.lastUrl || tab.view.webContents.getURL();
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function tabSessionEntry(tab: TabRuntime): BrowserSessionEntry | null {
  if (tab.owner !== 'user') return null;
  if (tab.kind === 'internal') {
    const url = internalUrlForTab(tab);
    return isTroveUrl(url) ? { kind: 'internal', url } : null;
  }
  const url = pageUrlForSession(tab);
  return url ? { kind: 'page', url } : null;
}

function saveBrowserSessionNow(): void {
  if (!sessionReady) return;
  try {
    const entries = pageTabs()
      .map((tab) => ({ id: tab.id, entry: tabSessionEntry(tab) }))
      .filter((item): item is { id: string; entry: BrowserSessionEntry } => Boolean(item.entry));
    const active = activeTab();
    const activePageId = active?.owner === 'user' ? active.id : lastPageTabId;
    const activeIndex = Math.max(
      0,
      entries.findIndex((entry) => entry.id === activePageId)
    );
    const session = serializeBrowserSession(
      entries.map((entry) => entry.entry),
      activeIndex
    );
    if (session.entries.length === 0) return;
    const target = browserSessionPath();
    const temporary = `${target}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(session), 'utf8');
    fs.renameSync(temporary, target);
  } catch (error) {
    console.warn('[tabs] failed to save session:', redactText(String(error)));
  }
}

function scheduleBrowserSessionSave(): void {
  if (!sessionReady) return;
  if (sessionSaveTimer) clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(() => {
    sessionSaveTimer = null;
    saveBrowserSessionNow();
  }, 300);
}

function windowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function currentWindowState(target: BaseWindow): WindowState | null {
  if (target.isDestroyed()) return null;
  const fullscreen = target.isFullScreen();
  const maximized = target.isMaximized();
  const bounds =
    fullscreen || maximized ? (lastNormalBounds ?? target.getNormalBounds()) : target.getBounds();
  return { bounds, maximized, fullscreen };
}

function saveWindowStateNow(): void {
  if (!win) return;
  const state = currentWindowState(win);
  if (!state) return;
  rememberedWindowState = state;
  lastNormalBounds = state.bounds;
  if (!saveWindowState(windowStatePath(), state)) {
    console.warn('[window] failed to save window state');
  }
}

function scheduleWindowStateSave(): void {
  if (windowStateSaveTimer) clearTimeout(windowStateSaveTimer);
  windowStateSaveTimer = setTimeout(() => {
    windowStateSaveTimer = null;
    saveWindowStateNow();
  }, 500);
}

function trackNormalWindowGeometry(): void {
  if (!win || win.isDestroyed()) return;
  if (win.isFullScreen() || win.isMaximized()) return;
  lastNormalBounds = win.getBounds();
  scheduleWindowStateSave();
}

function broadcastToUi(channel: string, payload: unknown): void {
  if (publishQuiesced) return;
  if (chromeView && !chromeView.webContents.isDestroyed()) {
    chromeView.webContents.send(channel, payload);
  }
  if (captureView && !captureView.webContents.isDestroyed()) {
    captureView.webContents.send(channel, payload);
  }
  for (const runtime of tabRuntime.values()) {
    if (runtime.kind !== 'internal') continue;
    if (!runtime.view.webContents.isDestroyed()) {
      runtime.view.webContents.send(channel, payload);
    }
  }
  const chatContents = chatSidecar?.view?.webContents;
  if (chatContents && !chatContents.isDestroyed()) {
    chatContents.send(channel, payload);
  }
}

function windowChromeState(): WindowChromeState {
  return {
    fullscreen: win?.isFullScreen() ?? false,
    customTitlebar: CUSTOM_TITLEBAR,
  };
}

function broadcastWindowChrome(): void {
  if (!chromeView || chromeView.webContents.isDestroyed()) return;
  chromeView.webContents.send(EVENTS.windowChrome, windowChromeState());
}

function copilotState(): CopilotState {
  const tabs = tabState();
  const snapshot = chatStore?.snapshot() ?? {
    thread: { id: 'main', title: 'Copilot', pinned: false, createdAt: 0, updatedAt: 0 },
    threads: [],
    messages: [],
    turns: [],
    activeTurnId: null,
  };
  const target = activePageTab();
  const chat = chatSelectionStatus();
  return {
    available: chat.available,
    ...snapshot,
    provider: agentProviderStatus,
    activeTab: tabs.tabs.find((tab) => tab.active) ?? null,
    agentTargetTab: target ? (tabs.tabs.find((tab) => tab.id === target.id) ?? null) : null,
    tabs: tabs.tabs,
    queuedCount: snapshot.turns.filter((turn) => turn.status === 'queued').length,
    modelId: chat.selection?.modelId ?? null,
    providerId: chat.selection?.providerId ?? null,
    providerName: chat.provider?.name ?? null,
    selection: chat.selection,
    permissionMode: appPreferences.chatPermissionMode,
    pendingApproval: approvalBroker?.pendingForThread(snapshot.thread.id) ?? null,
  };
}

function readChatSelection(raw: unknown): ChatSelection | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const providerId = typeof record.providerId === 'string' ? record.providerId.trim() : '';
  const modelId = typeof record.modelId === 'string' ? record.modelId.trim() : '';
  return providerId && modelId ? { providerId, modelId } : null;
}

function defaultChatSelection(): ChatSelection | null {
  const settings = agentProviderSettings;
  if (!settings) return null;
  const provider =
    settings.providers.find((entry) => entry.id === settings.activeProviderId) ??
    settings.providers[0] ??
    null;
  const modelId = provider?.models[0]?.id;
  return provider && modelId ? { providerId: provider.id, modelId } : null;
}

function effectiveChatSelection(): ChatSelection | null {
  const settings = agentProviderSettings;
  const selection = appPreferences.chatSelection;
  if (settings && selection) {
    const provider = settings.providers.find((entry) => entry.id === selection.providerId);
    if (provider?.models.some((model) => model.id === selection.modelId)) return selection;
  }
  return defaultChatSelection();
}

function providerHasSecret(provider: AgentProvider): boolean {
  return isLocalBaseUrl(provider.baseUrl) || providerSecretCache.has(provider.id);
}

const PROVIDER_REASON_KEYS: Record<AgentProviderUnavailableReason, MessageKey> = {
  'consent-required': 'settings.providerReason.consentRequired',
  'secret-missing': 'settings.providerReason.secretMissing',
  'local-unreachable': 'settings.providerReason.localUnreachable',
  'runtime-not-ready': 'settings.providerReason.runtimeNotReady',
  'no-provider': 'settings.providerReason.noProvider',
  'no-usable-provider': 'settings.providerReason.noUsableProvider',
  'provider-missing': 'settings.providerReason.providerMissing',
  'model-mismatch': 'settings.providerReason.modelMismatch',
};

function providerAvailability(provider: AgentProvider): {
  available: boolean;
  reason: AgentProviderUnavailableReason | null;
} {
  if (providerRequiresConsent(provider) && !provider.consent?.granted) {
    return { available: false, reason: 'consent-required' };
  }
  if (!providerHasSecret(provider)) {
    return { available: false, reason: 'secret-missing' };
  }
  if (isLocalBaseUrl(provider.baseUrl) && localProviderReachable.get(provider.id) === false) {
    return { available: false, reason: 'local-unreachable' };
  }
  return { available: true, reason: null };
}

interface ChatSelectionStatus {
  selection: ChatSelection | null;
  provider: AgentProvider | null;
  available: boolean;
  reason: AgentProviderUnavailableReason | null;
}

function chatSelectionStatus(): ChatSelectionStatus {
  if (!agentHost) {
    return {
      selection: effectiveChatSelection(),
      provider: null,
      available: false,
      reason: 'runtime-not-ready',
    };
  }
  const selection = effectiveChatSelection();
  if (!selection || !agentProviderSettings) {
    return { selection: null, provider: null, available: false, reason: 'no-provider' };
  }
  const provider =
    agentProviderSettings.providers.find((entry) => entry.id === selection.providerId) ?? null;
  if (!provider) {
    return { selection, provider: null, available: false, reason: 'provider-missing' };
  }
  const availability = providerAvailability(provider);
  return {
    selection,
    provider,
    available: availability.available,
    reason: availability.reason,
  };
}

function migrateLegacyChatModel(settings: AgentProviderSettings): void {
  const modelId = legacyChatModel;
  legacyChatModel = null;
  if (!modelId || appPreferences.chatSelection) return;
  const provider =
    settings.providers.find(
      (entry) =>
        entry.id === settings.activeProviderId && entry.models.some((model) => model.id === modelId)
    ) ?? settings.providers.find((entry) => entry.models.some((model) => model.id === modelId));
  if (!provider) return;
  appPreferences = {
    ...appPreferences,
    chatSelection: { providerId: provider.id, modelId },
  };
  persistAppPreferences();
}

function cacheProviderSecrets(settings: AgentProviderSettings): void {
  providerSecretCache.clear();
  for (const provider of settings.providers) {
    if (isLocalBaseUrl(provider.baseUrl)) continue;
    try {
      const secret = readProviderSecret(provider.id);
      if (secret) providerSecretCache.set(provider.id, secret);
    } catch (error) {
      console.warn(
        `[agent] could not read credential for ${provider.id}: ${redactText(String(error))}`
      );
    }
  }
}

function providerStatusFor(provider: AgentProvider, modelId: string | null): AgentProviderStatus {
  const availability = providerAvailability(provider);
  return {
    providerId: provider.id,
    providerName: provider.name,
    modelId,
    baseUrl: provider.baseUrl,
    local: isLocalBaseUrl(provider.baseUrl),
    available: availability.available,
    degraded: !availability.available || agentUsingFallback,
    reason: availability.reason,
    checkedAt: Date.now(),
  };
}

function refreshAgentProviderStatus(): void {
  const settings = agentProviderSettings;
  const selection = effectiveChatSelection();
  const selected =
    settings && selection
      ? (settings.providers.find((entry) => entry.id === selection.providerId) ?? null)
      : null;
  if (!selected || !agentHost) {
    const fallback =
      settings?.providers.find((entry) => entry.id === settings.activeProviderId) ??
      settings?.providers[0] ??
      null;
    setAgentProviderStatus({
      providerId: fallback?.id ?? null,
      providerName: fallback?.name ?? null,
      modelId: fallback?.models[0]?.id ?? null,
      baseUrl: fallback?.baseUrl ?? null,
      local: fallback ? isLocalBaseUrl(fallback.baseUrl) : false,
      available: false,
      degraded: true,
      reason: agentHost ? 'no-usable-provider' : 'runtime-not-ready',
      checkedAt: Date.now(),
    });
    return;
  }
  setAgentProviderStatus(providerStatusFor(selected, selection?.modelId ?? null));
}

function resolveChatWorkspaceRoot(): string | null {
  const configured = agentProviderSettings?.workingDir ?? null;
  if (workspaceRootCache?.configured === configured) return workspaceRootCache.root;
  try {
    const root = resolveWorkspaceDir(app.getPath('userData'), configured);
    workspaceRootCache = { configured, root };
    return root;
  } catch (error) {
    console.warn('[agent] workspace unavailable:', redactText(String(error)));
    return null;
  }
}

function agentConfigSnapshot(): AgentConfigSnapshot {
  const settings = agentProviderSettings;
  const providers = settings?.providers ?? [];
  const root = resolveChatWorkspaceRoot();
  return {
    providers: providers.map((provider) => {
      const availability = providerAvailability(provider);
      const summary: AgentProviderSummary = {
        id: provider.id,
        name: provider.name,
        preset: provider.preset,
        api: provider.api,
        baseUrl: provider.baseUrl,
        models: provider.models,
        ...(provider.headers ? { headers: provider.headers } : {}),
        ...(provider.authHeader !== undefined ? { authHeader: provider.authHeader } : {}),
        consentGranted: provider.consent?.granted === true,
        active: provider.id === settings?.activeProviderId,
        local: isLocalBaseUrl(provider.baseUrl),
        hasSecret: providerHasSecret(provider),
        available: availability.available,
        reason: availability.reason,
      };
      return summary;
    }),
    activeProviderId: settings?.activeProviderId ?? '',
    chatSelection: effectiveChatSelection(),
    chat: {
      personality: settings?.personality ?? { presetId: 'assistant', instructions: null },
      workingDir: settings?.workingDir ?? null,
      defaultWorkingDir: defaultWorkspaceDir(app.getPath('userData')),
      agentsMdPresent: Boolean(root && loadWorkspaceContext(root)),
    },
  };
}

function providerFromDraft(
  draft: AgentProviderDraft,
  existing: AgentProvider | null
): AgentProvider {
  return {
    id: draft.id,
    name: draft.name,
    preset: draft.preset ?? null,
    api: draft.api,
    baseUrl: draft.baseUrl,
    models: draft.models,
    ...(draft.headers ? { headers: draft.headers } : {}),
    ...(draft.authHeader !== undefined ? { authHeader: draft.authHeader } : {}),
    consent: draft.consentGranted
      ? (existing?.consent ?? {
          granted: true,
          grantedAt: new Date().toISOString(),
          scope: DEFAULT_CLOUD_CONSENT_SCOPE,
        })
      : null,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function testProviderConnection(provider: AgentProvider): Promise<AgentProviderTestResult> {
  const local = isLocalBaseUrl(provider.baseUrl);
  const secret = local ? null : providerSecretCache.get(provider.id);
  if (!local && !secret) {
    return { ok: false, reachable: false, status: null, code: 'secret-missing' };
  }

  const base = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = { ...(provider.headers ?? {}) };
  let url: string;
  if (provider.api === 'anthropic-messages') {
    url = `${base}/v1/models`;
    if (secret) headers['x-api-key'] = secret;
    headers['anthropic-version'] = '2023-06-01';
  } else if (provider.api === 'google-generative-ai') {
    url = `${base}/v1beta/models${secret ? `?key=${encodeURIComponent(secret)}` : ''}`;
  } else {
    url = `${base}/models`;
    if (secret && provider.authHeader !== false) headers.Authorization = `Bearer ${secret}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        reachable: false,
        status: response.status,
        code: 'unauthorized',
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        reachable: false,
        status: response.status,
        code: 'http-error',
      };
    }
    const models: string[] = [];
    try {
      const data = (await response.json()) as {
        data?: Array<{ id?: unknown }>;
        models?: Array<{ name?: unknown }>;
      };
      for (const entry of data.data ?? []) {
        if (typeof entry.id === 'string') models.push(entry.id);
      }
      for (const entry of data.models ?? []) {
        if (typeof entry.name === 'string') models.push(entry.name.replace(/^models\//, ''));
      }
    } catch {
      // A reachable endpoint without a JSON model list still counts as success.
    }
    if (local) localProviderReachable.set(provider.id, true);
    return {
      ok: true,
      reachable: true,
      status: response.status,
      models: [...new Set(models)].sort((a, b) => a.localeCompare(b)),
      code: 'connected',
    };
  } catch {
    if (local) localProviderReachable.set(provider.id, false);
    return { ok: false, reachable: false, status: null, code: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

function isChatPermissionMode(value: unknown): value is ChatPermissionMode {
  return value === 'auto' || value === 'ask' || value === 'full';
}

function broadcastCopilot(): void {
  if (!chatStore || publishQuiesced) return;
  broadcastToChat(EVENTS.copilot, copilotState());
}

function broadcastAutomations(): void {
  if (!automationService) return;
  const payload: AutomationEventPayload = { tasks: automationService.listViews() };
  broadcastToUi(EVENTS.automations, payload);
}

function ensureDefaultAutomations(): void {
  if (!automationTaskStore) return;
  if (appPreferences.automationSeedVersion >= AUTOMATION_SEED_VERSION) return;
  const seeded = ensureDefaultMediaAutomations({
    store: automationTaskStore,
    getSettings: () => agentProviderSettings,
    getSelection: () => effectiveChatSelection(),
    isSeeded: () => appPreferences.automationSeedVersion >= AUTOMATION_SEED_VERSION,
    markSeeded: () => {
      appPreferences = { ...appPreferences, automationSeedVersion: AUTOMATION_SEED_VERSION };
      persistAppPreferences();
    },
  });
  if (seeded) broadcastAutomations();
}

function broadcastTools(snapshot?: ToolCatalogSnapshot): void {
  broadcastToUi(EVENTS.tools, {
    disabledTools: snapshot?.disabledTools ?? appPreferences.disabledTools,
  });
}

function normalizedDisabledTools(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const names = new Set<string>();
  for (const value of raw) {
    if (typeof value === 'string' && PRESET_TOOL_NAMES.has(value)) names.add(value);
  }
  return [...names];
}

function applyDisabledTools(disabled: string[]): void {
  appPreferences = { ...appPreferences, disabledTools: disabled };
  persistAppPreferences();
}

function disabledToolSet(): ReadonlySet<string> {
  return new Set(appPreferences.disabledTools);
}

function applyDisabledSkills(names: string[]): void {
  appPreferences = { ...appPreferences, disabledSkills: names };
  persistAppPreferences();
}

function broadcastSkills(catalog?: SkillCatalog): void {
  broadcastToUi(EVENTS.skills, {
    catalog: catalog ?? listSkillCatalog(resolveChatWorkspaceRoot(), appPreferences.disabledSkills),
  });
}

function broadcastToChat(channel: string, payload: unknown): void {
  broadcastToUi(channel, payload);
  const contents = chatSidecar?.view?.webContents;
  if (contents && !contents.isDestroyed()) contents.send(channel, payload);
}

/**
 * Remember the active chat thread so the next launch restores it.
 */
function rememberChatThread(): void {
  if (!chatStore) return;
  if (appPreferences.activeChatThread === chatStore.threadId) return;
  appPreferences = { ...appPreferences, activeChatThread: chatStore.threadId };
  persistAppPreferences();
}

function setAgentProviderStatus(status: AgentProviderStatus): void {
  agentProviderStatus = status;
  broadcastToUi(EVENTS.agentProvider, status);
  broadcastCopilot();
}

function preferencesPath(): string {
  return path.join(app.getPath('userData'), 'app-preferences.json');
}

function loadAppPreferences(): AppPreferences {
  try {
    const raw = JSON.parse(fs.readFileSync(preferencesPath(), 'utf8')) as Record<string, unknown>;
    legacyChatModel = typeof raw.chatModel === 'string' && raw.chatModel ? raw.chatModel : null;
    return {
      launchAtLogin: raw.launchAtLogin === true,
      chatOpen: raw.chatOpen !== false,
      activeChatThread: typeof raw.activeChatThread === 'string' ? raw.activeChatThread : null,
      chatSelection: readChatSelection(raw.chatSelection),
      chatPermissionMode: isChatPermissionMode(raw.chatPermissionMode)
        ? raw.chatPermissionMode
        : 'auto',
      captureOpen: raw.captureOpen === true,
      capturePanelWidth: normalizeCapturePanelWidth(raw.capturePanelWidth),
      searchEngine: normalizeSearchEngine(raw.searchEngine),
      themeMode: normalizeThemeMode(raw.themeMode),
      language: raw.language === 'en' || raw.language === 'zh-CN' ? raw.language : null,
      keychainAutofill: raw.keychainAutofill === true,
      disabledTools: normalizeDisabledTools(raw.disabledTools),
      disabledSkills: sanitizeDisabledSkillNames(raw.disabledSkills),
      automationSeedVersion:
        typeof raw.automationSeedVersion === 'number' &&
        Number.isInteger(raw.automationSeedVersion) &&
        raw.automationSeedVersion >= 0
          ? raw.automationSeedVersion
          : 0,
      sitePermissions: sanitizeSitePermissions(raw.sitePermissions),
    };
  } catch {
    legacyChatModel = null;
    return {
      launchAtLogin: false,
      chatOpen: true,
      activeChatThread: null,
      chatSelection: null,
      chatPermissionMode: 'auto',
      captureOpen: false,
      capturePanelWidth: 320,
      searchEngine: DEFAULT_SEARCH_ENGINE,
      themeMode: 'system',
      language: null,
      keychainAutofill: false,
      disabledTools: [],
      disabledSkills: [],
      automationSeedVersion: 0,
      sitePermissions: [],
    };
  }
}

function persistAppPreferences(): void {
  try {
    fs.writeFileSync(preferencesPath(), JSON.stringify(appPreferences), 'utf8');
  } catch (error) {
    console.warn('[app] failed to save preferences:', redactText(String(error)));
  }
}

type ResolvedTheme = 'light' | 'dark';

const THEME_WINDOW_BACKGROUNDS: Record<ResolvedTheme, string> = {
  light: '#EFEFEE',
  dark: '#1F1F1F',
};

function normalizeDisabledTools(value: unknown): string[] {
  return normalizedDisabledTools(value);
}

function normalizeThemeMode(value: unknown): ThemeMode {
  if (value === 'light' || value === 'dark' || value === 'system') return value;
  // Migrate the legacy `auto` preference name.
  if (value === 'auto') return 'system';
  return 'system';
}

function applyNativeTheme(mode: ThemeMode): ResolvedTheme {
  nativeTheme.themeSource = mode;
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function bootGlassBackend(): GlassBackend {
  const state = resolveGlassState({
    platform: process.platform,
    disabled: process.env.BMR_DISABLE_GLASS === '1',
    reduceTransparency: glassSupport.reduceTransparency,
    fullscreen: false,
    liquidSupported: glassSupport.liquid,
  });
  return state.active ? state.backend : 'opaque';
}

function glassState(): GlassState {
  return resolveGlassState({
    platform: process.platform,
    disabled: process.env.BMR_DISABLE_GLASS === '1',
    reduceTransparency: glassSupport.reduceTransparency,
    fullscreen: win?.isFullScreen() ?? false,
    liquidSupported: glassSupport.liquid,
    liquidStyle: resolveGlassStyle(),
  });
}

function broadcastGlass(): void {
  if (!win) return;
  const state = glassState();
  broadcastToUi(EVENTS.glass, state);
  const contents = chatSidecar?.view?.webContents;
  if (contents && !contents.isDestroyed()) contents.send(EVENTS.glass, state);
  if (omniboxView && !omniboxView.webContents.isDestroyed()) {
    omniboxView.webContents.send(EVENTS.glass, state);
  }
  if (toolsMenuView && !toolsMenuView.webContents.isDestroyed()) {
    toolsMenuView.webContents.send(EVENTS.glass, state);
  }
}

/** Glass needs a transparent window; fullscreen swaps back to an opaque canvas. */
function applyGlassWindowMode(): void {
  if (!win || win.isDestroyed()) return;
  const state = glassState();
  const resolved: ResolvedTheme = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  if (state.active) {
    win.setBackgroundColor('#00000000');
    if (process.platform === 'darwin') {
      win.setVibrancy(state.backend === 'vibrancy' ? 'under-window' : null);
    }
  } else {
    win.setBackgroundColor(THEME_WINDOW_BACKGROUNDS[resolved]);
    if (process.platform === 'darwin') win.setVibrancy(null);
    mainGlass?.clear();
  }
  chatSidecar?.setBackgroundColor(state.active ? '#00000000' : THEME_WINDOW_BACKGROUNDS[resolved]);
  // The single window pane must show through the Capture and chat columns.
  backdropView?.setBackgroundColor(state.active ? '#00000000' : THEME_WINDOW_BACKGROUNDS[resolved]);
  broadcastGlass();
  layout();
}

function applyWindowTheme(resolved: ResolvedTheme): void {
  const state = glassState();
  if (win && !win.isDestroyed()) {
    win.setBackgroundColor(state.active ? '#00000000' : THEME_WINDOW_BACKGROUNDS[resolved]);
  }
  backdropView?.setBackgroundColor(state.active ? '#00000000' : THEME_WINDOW_BACKGROUNDS[resolved]);
  chatSidecar?.setBackgroundColor(state.active ? '#00000000' : THEME_WINDOW_BACKGROUNDS[resolved]);
  mainGlass?.setTint(glassTint(resolved));
  chatSidecar?.setGlassTint(glassTint(resolved));
}

function applyLoginItem(): boolean {
  try {
    const current = app.getLoginItemSettings().openAtLogin;
    if (current === appPreferences.launchAtLogin) return true;
    app.setLoginItemSettings({ openAtLogin: appPreferences.launchAtLogin });
    return app.getLoginItemSettings().openAtLogin === appPreferences.launchAtLogin;
  } catch (error) {
    console.warn('[app] failed to apply login item:', redactText(String(error)));
    return false;
  }
}

function broadcastPanels(): void {
  broadcastToChat(EVENTS.panels, panelState);
}

function resolveChatPresentation(): ChatPresentation {
  const w = liveWindow();
  if (!w || !panelState.chatOpen) return 'off';
  const bounds = w.getBounds();
  const display = screen.getDisplayMatching(bounds);
  return resolveChatDock({
    nativeAvailable: windowOrderBackend().mode === 'native',
    fullscreen: w.isFullScreen(),
    spaceRight: display.workArea.x + display.workArea.width - (bounds.x + bounds.width),
  });
}

function chatDockRect(): ReturnType<typeof computeLayout>['chatRect'] {
  if (!win) return null;
  const [width, height] = win.getContentSize();
  return computeLayout(
    { width, height },
    {
      chatDock: resolveChatPresentation(),
      captureOpen: panelState.captureOpen,
      internalTab: activeTabIsInternal(),
    }
  ).chatRect;
}

/**
 * Apply the presentation state machine (`off | floating | docked`) whenever the
 * window moves, resizes, enters fullscreen, or the toggle changes.
 */
function evaluateChatPresentation(options: { animate?: boolean; focus?: boolean } = {}): void {
  if (!chatSidecar || !win) return;
  const next = resolveChatPresentation();
  if (next === chatSidecar.currentPresentation()) {
    if (next === 'docked') {
      const rect = chatDockRect();
      if (rect) chatSidecar.updateDockRect(rect);
    }
    if (panelState.chatDock !== next) {
      panelState = { ...panelState, chatDock: next };
      broadcastPanels();
    }
    return;
  }
  void chatSidecar.apply(next, chatDockRect(), options);
  if (panelState.chatDock !== next) {
    panelState = { ...panelState, chatDock: next };
    broadcastPanels();
  }
  layout();
}

function setPanelOpen(panel: 'chat' | 'capture', open: boolean): PanelState {
  panelState =
    panel === 'chat' ? { ...panelState, chatOpen: open } : { ...panelState, captureOpen: open };
  appPreferences = {
    ...appPreferences,
    chatOpen: panelState.chatOpen,
    captureOpen: panelState.captureOpen,
  };
  persistAppPreferences();
  layout();
  broadcastPanels();
  if (panel === 'chat') evaluateChatPresentation();
  return panelState;
}

/** Store the preferred Capture panel width; the effective width is clamped at layout time. */
function setCapturePanelWidth(width: number, commit: boolean): number {
  const next = normalizeCapturePanelWidth(width);
  const changed = appPreferences.capturePanelWidth !== next;
  if (changed) {
    appPreferences = { ...appPreferences, capturePanelWidth: next };
    layout();
  }
  if (commit) persistAppPreferences();
  return next;
}

function setLaunchAtLogin(enabled: boolean): AppPreferences {
  const previous = appPreferences;
  appPreferences = { ...appPreferences, launchAtLogin: enabled };
  if (!applyLoginItem()) {
    appPreferences = previous;
    throw new Error('login-item-not-permitted');
  }
  persistAppPreferences();
  updateTrayMenu();
  return appPreferences;
}

function showMainWindow(): void {
  const w = liveWindow();
  if (!w) return;
  w.show();
  w.focus();
}

function trayIcon(): NativeImage {
  const size = 16;
  const buffer = Buffer.alloc(size * size * 4);
  const center = (size - 1) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const distance = Math.hypot(x - center, y - center);
      if (distance > 6.5) continue;
      const offset = (y * size + x) * 4;
      buffer[offset] = 255;
      buffer[offset + 1] = 255;
      buffer[offset + 2] = 255;
      buffer[offset + 3] = 255;
    }
  }
  const image = nativeImage.createFromBitmap(buffer, { width: size, height: size });
  image.setTemplateImage(true);
  return image;
}

function updateTrayMenu(): void {
  if (!tray) return;
  const active = agentRunManager?.getActiveRun() ?? null;
  const statusLabels: Record<string, string> = {
    queued: nt('native.agentStatus.queued'),
    running: nt('native.agentStatus.running'),
    paused: nt('native.agentStatus.paused'),
    waiting_for_user: nt('native.agentStatus.waitingForUser'),
    interrupted: nt('native.agentStatus.interrupted'),
  };
  const statusLabel = active
    ? statusLabels[active.status] || active.status
    : nt('native.tray.notRunning');
  const items: MenuItemConstructorOptions[] = [
    {
      label: nt('native.tray.showApp', { app: APP_DISPLAY_NAME }),
      click: showMainWindow,
    },
    {
      label: nt('native.tray.newTab'),
      click: () => {
        void createPageTab(null).then(showMainWindow);
      },
    },
    { type: 'separator' },
    { label: nt('native.tray.agent', { status: statusLabel }), enabled: false },
  ];
  if (active && active.status === 'running') {
    items.push({
      label: nt('native.tray.pause'),
      click: () => {
        void agentRunManager?.pause(active.id).catch(() => undefined);
      },
    });
  }
  if (
    active &&
    (active.status === 'paused' ||
      active.status === 'waiting_for_user' ||
      active.status === 'interrupted')
  ) {
    items.push({
      label: nt('native.tray.resume'),
      click: () => {
        void agentRunManager?.resume(active.id).catch(() => undefined);
      },
    });
  }
  if (active) {
    items.push({
      label: nt('native.tray.stop'),
      click: () => {
        void agentRunManager?.stop(active.id).catch(() => undefined);
      },
    });
  }
  items.push({ type: 'separator' }, { label: nt('native.tray.quit'), role: 'quit' });
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.setToolTip(nt('native.tray.tooltip', { app: APP_DISPLAY_NAME, status: statusLabel }));
}

function setupTray(): void {
  if (tray) return;
  try {
    tray = new Tray(trayIcon());
    tray.on('click', showMainWindow);
    updateTrayMenu();
  } catch (error) {
    console.warn('[app] tray unavailable:', redactText(String(error)));
    tray = null;
  }
}

async function checkActiveProvider(): Promise<AgentProviderStatus | null> {
  const settings = agentProviderSettings;
  if (!settings || providerChecking) return agentProviderStatus;
  const selection = effectiveChatSelection();
  const provider =
    (selection && settings.providers.find((entry) => entry.id === selection.providerId)) ||
    settings.providers.find((entry) => entry.id === settings.activeProviderId) ||
    settings.providers[0] ||
    null;
  if (!provider) return agentProviderStatus;
  providerChecking = true;
  try {
    if (isLocalBaseUrl(provider.baseUrl)) {
      const available = await isOllamaModelAvailable({
        baseUrl: provider.baseUrl,
        modelId: provider.models[0]?.id ?? '',
      });
      localProviderReachable.set(provider.id, available);
    }
  } finally {
    providerChecking = false;
  }
  refreshAgentProviderStatus();
  return agentProviderStatus;
}

function createDockAdapter(): DockAdapter {
  const dock = process.platform === 'darwin' ? app.dock : undefined;
  if (!dock) {
    return {
      setBadge: () => undefined,
      bounce: () => 0,
      cancelBounce: () => undefined,
    };
  }
  return {
    setBadge: (text) => dock.setBadge(text),
    bounce: (type) => dock.bounce(type),
    cancelBounce: (id) => dock.cancelBounce(id),
  };
}

interface PendingConfirmation {
  resolve: (allowed: boolean) => void;
  timer: NodeJS.Timeout;
}

const pendingConfirmations = new Map<string, PendingConfirmation>();
let confirmationCounter = 0;
const permissionQueues = new Map<string, PermissionQueue>();
let sharedPermissionStore: PermissionDecisionStore | null = null;

function bringChromeToFront(): void {
  const w = liveWindow();
  if (!w || !chromeView) return;
  endOmniboxSession();
  w.contentView.addChildView(chromeView);
}

function aggregatePermissionRequests(): PermissionRequestState[] {
  return [...permissionRequestsByPartition.values()].flat();
}

function publishPermissionQueue(): void {
  if (chromeView && !chromeView.webContents.isDestroyed()) {
    chromeView.webContents.send(EVENTS.permissionQueue, {
      requests: aggregatePermissionRequests(),
    } satisfies PermissionQueueSnapshot);
  }
  updatePermissionBubble();
}

function emitPermissionSnapshot(partition: string, snapshot: PermissionQueueSnapshot): void {
  permissionRequestsByPartition.set(partition, snapshot.requests);
  publishPermissionQueue();
}

function currentPermissionHead(): PermissionRequestState | null {
  const tabId = activeTab()?.id ?? null;
  if (!tabId) return null;
  return aggregatePermissionRequests().find((request) => request.tabId === tabId) ?? null;
}

function dismissPermissionBubble(): void {
  const head = currentPermissionHead();
  if (head) permissionBubbleDismissedId = head.id;
  permissionBubbleForcedId = null;
  updatePermissionBubble();
}

function openPermissionBubble(): void {
  const head = currentPermissionHead();
  if (!head) return;
  permissionBubbleForcedId = head.id;
  updatePermissionBubble();
}

function releasePermissionInputGuard(): void {
  if (!permissionInputGuard) return;
  const { contents, keyHandler, pointerHandler } = permissionInputGuard;
  permissionInputGuard = null;
  if (contents.isDestroyed()) return;
  contents.removeListener('before-input-event', keyHandler);
  contents.removeListener('input-event', pointerHandler);
}

function attachPermissionInputGuard(contents: WebContents | null): void {
  releasePermissionInputGuard();
  if (!contents || contents.isDestroyed()) return;
  const keyHandler = (event: ElectronEvent, input: ElectronInput) => {
    if (permissionInputAction(input) !== 'dismiss-and-prevent') return;
    event.preventDefault();
    dismissPermissionBubble();
  };
  const pointerHandler = (_event: ElectronEvent, input: ElectronInputEvent) => {
    if (permissionInputAction(input) === 'dismiss') dismissPermissionBubble();
  };
  permissionInputGuard = { contents, keyHandler, pointerHandler };
  contents.on('before-input-event', keyHandler);
  contents.on('input-event', pointerHandler);
}

function configurePermissionBubbleView(view: WebContentsView): void {
  const contents = view.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, url) => {
    if (url.startsWith(`file://${UI_DIR}`)) return;
    const dev = uiDevServerUrl();
    if (dev && url.startsWith(dev)) return;
    event.preventDefault();
  });
}

function ensurePermissionBubbleView(): WebContentsView | null {
  if (!win) return null;
  if (permissionBubbleView && !permissionBubbleView.webContents.isDestroyed()) {
    return permissionBubbleView;
  }

  const view = new WebContentsView({
    webPreferences: {
      partition: 'persist:ui',
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
    },
  });
  configurePermissionBubbleView(view);
  view.setBackgroundColor('#00000000');
  permissionBubbleView = view;
  permissionBubbleAttached = false;
  permissionBubbleReady = false;
  view.webContents.on('did-finish-load', () => {
    permissionBubbleReady = true;
    updatePermissionBubble();
  });
  void loadUiPage(view.webContents, PERMISSION_BUBBLE_PAGE).catch((error) => {
    console.warn('[permission-bubble] failed to load:', redactText(String(error)));
    if (permissionBubbleView === view) permissionBubbleView = null;
    permissionBubbleAttached = false;
    permissionBubbleReady = false;
    try {
      win?.contentView.removeChildView(view);
    } catch {
      // View was not attached.
    }
    try {
      view.webContents.close();
    } catch {
      // Already destroyed.
    }
  });
  return view;
}

function permissionBubbleBounds(): { x: number; y: number; width: number; height: number } | null {
  if (!win || !permissionBubbleAnchor) return null;
  const [width, height] = win.getContentSize();
  return computePermissionBubbleRect(permissionBubbleAnchor, permissionBubbleHeight, {
    width,
    height,
  });
}

function positionPermissionBubble(): void {
  if (!permissionBubbleView) return;
  const bounds = permissionBubbleBounds();
  if (!bounds) return;
  const current = permissionBubbleView.getBounds();
  if (
    current.x !== bounds.x ||
    current.y !== bounds.y ||
    current.width !== bounds.width ||
    current.height !== bounds.height
  ) {
    permissionBubbleView.setBounds(bounds);
  }
}

function showPermissionBubble(): boolean {
  const w = liveWindow();
  if (!w) return false;
  const view = ensurePermissionBubbleView();
  if (!view) return false;
  if (!permissionBubbleBounds()) return false;
  if (!permissionBubbleAttached) {
    w.contentView.addChildView(view);
    permissionBubbleAttached = true;
  }
  positionPermissionBubble();
  const children = w.contentView.children;
  if (children[children.length - 1] !== view) w.contentView.addChildView(view);
  view.setVisible(true);
  // Suggestions own the top overlay slot: a bubble anchored below the address
  // field must never cover an open suggestion list.
  if (omniboxViewAttached) raiseOmniboxOverlay();
  return true;
}

function hidePermissionBubble(): void {
  if (permissionBubbleView && !permissionBubbleView.webContents.isDestroyed()) {
    permissionBubbleView.setVisible(false);
    const w = liveWindow();
    if (w && permissionBubbleAttached) {
      try {
        w.contentView.removeChildView(permissionBubbleView);
      } catch {
        // View was not attached.
      }
      permissionBubbleAttached = false;
    }
  }
  releasePermissionInputGuard();
}

function updatePermissionBubble(): void {
  const decision = resolvePermissionBubbleView({
    isHome: activeTabIsPage(),
    activeTabId: activeTab()?.id ?? null,
    requests: aggregatePermissionRequests(),
    dismissedRequestId: permissionBubbleDismissedId,
    forcedRequestId: permissionBubbleForcedId,
    addressFocused: permissionAddressFocused || omniboxSessionActive,
    chromePopoverOpen,
    confirmOpen: pendingConfirmations.size > 0,
  });

  if (!decision.visible || !decision.request) {
    permissionBubbleStateKey = '';
    hidePermissionBubble();
    return;
  }

  const key = `${decision.request.id}|${decision.pending}`;
  const state: PermissionBubbleState = { request: decision.request, pending: decision.pending };
  if (permissionBubbleReady && permissionBubbleView && key !== permissionBubbleStateKey) {
    permissionBubbleStateKey = key;
    permissionBubbleView.webContents.send(EVENTS.permissionBubbleState, state);
  }
  // A bubble that has not finished loading would be an invisible click blocker,
  // so create the view first (the load completion re-runs this update) and only
  // then decide whether it may be shown.
  if (!ensurePermissionBubbleView()) return;
  if (!permissionBubbleReady) return;
  if (!showPermissionBubble()) {
    permissionBubbleStateKey = '';
    return;
  }
  attachPermissionInputGuard(activeTab()?.view.webContents ?? null);
}

function tabIdForContents(contents: WebContents): string | null {
  for (const runtime of tabRuntime.values()) {
    if (runtime.view.webContents === contents) return runtime.id;
  }
  return null;
}

/** Denies a closing or navigating tab's pending permission requests. */
function resolveTabPermissions(tabId: string, partition: string): void {
  permissionQueues.get(partition)?.resolveTab(tabId);
}

function permissionQueueFor(partition: string): PermissionQueue {
  const existing = permissionQueues.get(partition);
  if (existing) return existing;

  let store: PermissionDecisionStore;
  if (partition === SHARED_PARTITION) {
    if (!sharedPermissionStore) {
      sharedPermissionStore = createMemoryPermissionStore(appPreferences.sitePermissions, () => {
        appPreferences.sitePermissions = sharedPermissionStore?.list() ?? [];
        persistAppPreferences();
      });
    }
    store = sharedPermissionStore;
  } else {
    store = createMemoryPermissionStore();
  }

  const queue = new PermissionQueue({
    store,
    emit: (snapshot) => emitPermissionSnapshot(partition, snapshot),
    tabIdFor: tabIdForContents,
  });
  permissionQueues.set(partition, queue);
  return queue;
}

function disposePermissionQueue(partition: string): void {
  const queue = permissionQueues.get(partition);
  if (!queue) return;
  queue.dispose();
  permissionQueues.delete(partition);
  permissionRequestsByPartition.delete(partition);
  publishPermissionQueue();
}

function requestConfirmation(
  title: string,
  message: string,
  confirmLabel = nt('native.dialog.allow'),
  denyLabel = nt('native.dialog.deny')
): Promise<boolean> {
  if (!chromeView || !win) return Promise.resolve(false);
  return new Promise((resolve) => {
    const id = `confirm-${++confirmationCounter}`;
    const timer = setTimeout(() => resolveConfirmation(id, false), 30_000);
    pendingConfirmations.set(id, { resolve, timer });
    const request: ConfirmRequestState = { id, title, message, confirmLabel, denyLabel };
    bringChromeToFront();
    updatePermissionBubble();
    chromeView?.webContents.send(EVENTS.confirmRequest, request);
  });
}

function resolveConfirmation(id: string, allowed: boolean): boolean {
  const pending = pendingConfirmations.get(id);
  if (!pending) return false;
  clearTimeout(pending.timer);
  pendingConfirmations.delete(id);
  pending.resolve(allowed);
  chromeView?.webContents.send(EVENTS.confirmResolved, { id, allowed });
  if (pendingConfirmations.size === 0) {
    attachActiveContent(false);
  }
  updatePermissionBubble();
  return true;
}

function refreshNavigationState(): void {
  const tab = activeTab();
  if (!tab || tab.loadingErrorPage) return;
  const contents = tab.view.webContents;
  publishState({
    url: displayUrl(contents),
    title: contents.getTitle() || state.title,
    loading: contents.isLoading(),
    canGoBack: contents.navigationHistory.canGoBack(),
    canGoForward: contents.navigationHistory.canGoForward(),
    error: tab.error,
    view: 'page',
  });
}

function publishActiveTabState(tab: TabRuntime): void {
  if (tab.loadingErrorPage) {
    publishState({
      view: 'page',
      url: tab.lastFailedUrl,
      error: tab.error,
      loading: false,
      loadProgress: 0,
    });
    return;
  }
  const contents = tab.view.webContents;
  const loading = contents.isLoading();
  publishState({
    view: 'page',
    url: displayUrl(contents),
    title: contents.getTitle() || state.title,
    loading,
    loadProgress: loading ? 0.08 : 0,
    canGoBack: contents.navigationHistory.canGoBack(),
    canGoForward: contents.navigationHistory.canGoForward(),
    error: tab.error,
  });
}

function ensureCaptureView(): WebContentsView | null {
  if (!win) return null;
  if (captureView && !captureView.webContents.isDestroyed()) return captureView;
  const view = new WebContentsView({
    webPreferences: {
      partition: 'persist:ui',
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
    },
  });
  hardenChromeView(view);
  // The panel page paints its own surface; transparency lets the native
  // capture glass region show through while glass is active.
  view.setBackgroundColor('#00000000');
  captureView = view;
  captureViewAttached = false;
  void loadUiPage(view.webContents, CAPTURE_PANEL_PAGE).catch((error) => {
    console.warn('[capture-panel] failed to load:', redactText(String(error)));
  });
  return view;
}

function layoutCapturePanel(size: { width: number; height: number }): void {
  const w = liveWindow();
  if (!w) return;
  const rect = computeCapturePanel(size, {
    chatDock: resolveChatPresentation(),
    captureOpen: panelState.captureOpen,
    captureWidth: appPreferences.capturePanelWidth,
    internalTab: activeTabIsInternal(),
  });
  if (!rect) {
    hideHoverPreview();
    if (captureView && captureViewAttached) {
      try {
        w.contentView.removeChildView(captureView);
      } catch {
        // View was not attached.
      }
      captureViewAttached = false;
    }
    return;
  }
  const view = ensureCaptureView();
  if (!view) return;
  view.setBounds(rect);
  if (!captureViewAttached) {
    w.contentView.addChildView(view);
    captureViewAttached = true;
  }
}

function destroyHoverPreview(): void {
  hoverPreviewHtml = '';
  hoverPreviewSession = null;
  const view = hoverPreviewView;
  hoverPreviewView = null;
  if (!view) return;
  if (win && isViewAttached(view)) {
    try {
      win.contentView.removeChildView(view);
    } catch {
      // View was not attached.
    }
  }
  if (!view.webContents.isDestroyed()) view.webContents.close();
}

function ensureHoverPreviewView(targetSession: Session): WebContentsView {
  if (
    hoverPreviewView &&
    !hoverPreviewView.webContents.isDestroyed() &&
    hoverPreviewSession === targetSession
  ) {
    return hoverPreviewView;
  }
  destroyHoverPreview();
  const view = new WebContentsView({
    webPreferences: {
      session: targetSession,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  view.setBackgroundColor('#00000000');
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('will-navigate', (event) => event.preventDefault());
  view.setVisible(false);
  hoverPreviewView = view;
  hoverPreviewSession = targetSession;
  return view;
}

function showHoverPreview(input: CaptureHoverPreviewInput): void {
  const w = liveWindow();
  if (!w) return;
  const tab = activeTab();
  const targetSession = tab && tab.kind === 'page' ? tab.view.webContents.session : null;
  if (!targetSession) {
    hideHoverPreview();
    return;
  }
  const [width, height] = w.getContentSize();
  const panelRect = computeCapturePanel(
    { width, height },
    {
      chatDock: resolveChatPresentation(),
      captureOpen: panelState.captureOpen,
      captureWidth: appPreferences.capturePanelWidth,
      internalTab: activeTabIsInternal(),
    }
  );
  if (!panelRect) {
    hideHoverPreview();
    return;
  }

  const margin = 8;
  const gap = 10;
  let x = panelRect.x - input.width - gap;
  if (x < margin) x = margin;
  const minY = panelRect.y + margin;
  const maxY = height - input.height - margin;
  const y = Math.max(minY, Math.min(panelRect.y + input.anchorTop, Math.max(minY, maxY)));

  const view = ensureHoverPreviewView(targetSession);
  view.setBounds({ x, y, width: input.width, height: input.height });
  const html = buildHoverPreviewHtml({ url: input.url, error: input.error });
  if (html !== hoverPreviewHtml) {
    hoverPreviewHtml = html;
    void view.webContents
      .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
      .catch((error) =>
        console.warn('[capture-hover] failed to load preview:', redactText(String(error)))
      );
  }
  if (!isViewAttached(view)) {
    const captureIndex =
      captureViewAttached && captureView ? w.contentView.children.indexOf(captureView) : -1;
    if (captureIndex >= 0) w.contentView.addChildView(view, captureIndex);
    else w.contentView.addChildView(view);
  }
  view.setVisible(true);
}

function hideHoverPreview(): void {
  if (!hoverPreviewView || hoverPreviewView.webContents.isDestroyed()) return;
  hoverPreviewView.setVisible(false);
}

function openHistoryStore(): HistoryStore | null {
  try {
    return new HistoryStore({
      databasePath: path.join(app.getPath('userData'), 'omnibox-history.db'),
      Database: loadElectronDatabaseConstructor(),
    });
  } catch (error) {
    console.warn('[omnibox] history unavailable:', redactText(String(error)));
    return null;
  }
}

function historyUrlFor(tab: TabRuntime, url: string): string | null {
  if (tab.owner !== 'user' || tab.loadingErrorPage) return null;
  if (isUiDevUrl(url)) return null;
  if (isTroveUrl(url)) {
    const canonical = canonicalTroveUrl(url);
    return canonical && canonical !== START_ROUTE_URL ? canonical : null;
  }
  return isHttpUrl(url) ? url : null;
}

function recordHistoryVisit(tab: TabRuntime, url: string): void {
  if (!historyStore) return;
  const storeUrl = historyUrlFor(tab, url);
  if (!storeUrl) return;
  try {
    const title = isTroveUrl(storeUrl)
      ? internalTitleFor(tab)
      : tab.view.webContents.getTitle() || '';
    historyStore.recordVisit(storeUrl, title);
  } catch (error) {
    console.warn('[omnibox] failed to record visit:', redactText(String(error)));
  }
}

function recordHistoryTitle(tab: TabRuntime, url: string, title: string): void {
  if (!historyStore) return;
  const storeUrl = historyUrlFor(tab, url);
  if (!storeUrl) return;
  try {
    historyStore.recordTitle(storeUrl, isTroveUrl(storeUrl) ? internalTitleFor(tab) : title);
  } catch (error) {
    console.warn('[omnibox] failed to record title:', redactText(String(error)));
  }
}

function configureOmniboxView(view: WebContentsView): void {
  const contents = view.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, url) => {
    if (url.startsWith(`file://${UI_DIR}`)) return;
    const dev = uiDevServerUrl();
    if (dev && url.startsWith(dev)) return;
    event.preventDefault();
  });
}

function ensureOmniboxView(): WebContentsView | null {
  if (!win) return null;
  if (omniboxView && !omniboxView.webContents.isDestroyed()) return omniboxView;

  const view = new WebContentsView({
    webPreferences: {
      partition: 'persist:ui',
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
    },
  });
  configureOmniboxView(view);
  view.setBackgroundColor('#00000000');
  omniboxView = view;
  omniboxViewAttached = false;
  omniboxReady = false;
  view.webContents.on('did-finish-load', () => {
    omniboxReady = true;
    if (!omniboxViewAttached) return;
    view.webContents.send(EVENTS.omniboxResults, {
      suggestions: omniboxSuggestions,
      inline: omniboxInline,
      query: lastOmniboxQuery,
    } satisfies OmniboxResults);
    view.webContents.send(EVENTS.omniboxHighlight, omniboxSelectedIndex);
  });
  void loadUiPage(view.webContents, OMNIBOX_PAGE).catch((error) => {
    console.warn('[omnibox] failed to load:', redactText(String(error)));
    if (omniboxView === view) omniboxView = null;
    try {
      view.webContents.close();
    } catch {
      // Already destroyed.
    }
    hideOmniboxOverlay();
  });
  return view;
}

function positionOmniboxOverlay(force = false): void {
  if (!win || !omniboxView || !omniboxRect) return;
  const [width, height] = win.getContentSize();
  const next = computeOmniboxOverlayRect(omniboxRect, omniboxSuggestions.length, {
    width,
    height,
  });
  const current = omniboxView.getBounds();
  if (
    force ||
    current.x !== next.x ||
    current.y !== next.y ||
    current.width !== next.width ||
    current.height !== next.height
  ) {
    omniboxView.setBounds(next);
  }
}

function prepareOmniboxOverlay(): void {
  const w = liveWindow();
  if (!w) return;
  const view = ensureOmniboxView();
  if (!view) return;
  view.setVisible(false);
  w.contentView.addChildView(view);
  omniboxViewAttached = false;
}

function showOmniboxOverlay(): void {
  const w = liveWindow();
  if (!w || !omniboxRect || omniboxSuggestions.length === 0) {
    hideOmniboxOverlay();
    return;
  }
  if (nativeOmnibox && omniboxStripId !== null) {
    syncNativeOmnibox(true);
    return;
  }
  const view = ensureOmniboxView();
  if (!view) return;
  // macOS keeps the old hit rectangle when a hidden view is shown again with
  // unchanged bounds, so refresh the frame before making the rows clickable.
  positionOmniboxOverlay(true);
  if (omniboxReady) {
    view.webContents.send(EVENTS.omniboxResults, {
      suggestions: omniboxSuggestions,
      inline: omniboxInline,
      query: lastOmniboxQuery,
    } satisfies OmniboxResults);
    view.webContents.send(EVENTS.omniboxHighlight, omniboxSelectedIndex);
  }
  const children = w.contentView.children;
  if (children[children.length - 1] !== view) w.contentView.addChildView(view);
  view.setVisible(true);
  omniboxViewAttached = true;
  if (permissionBubbleAttached) hidePermissionBubble();
}

function raiseOmniboxOverlay(): void {
  const w = liveWindow();
  if (!w || !omniboxView || !omniboxViewAttached) return;
  const children = w.contentView.children;
  if (children[children.length - 1] !== omniboxView) {
    w.contentView.addChildView(omniboxView);
  }
}

function hideOmniboxOverlay(): void {
  if (omniboxView && !omniboxView.webContents.isDestroyed()) {
    omniboxView.setVisible(false);
  }
  omniboxViewAttached = false;
  omniboxSelectedIndex = -1;
  omniboxSuggestions = [];
  omniboxInline = null;
  omniboxView?.webContents.send(EVENTS.omniboxClosed);
  syncNativeOmnibox(false);
}

function releaseToolsMenuInputGuard(): void {
  if (!toolsMenuInputGuard) return;
  const { contents, keyHandler, pointerHandler } = toolsMenuInputGuard;
  toolsMenuInputGuard = null;
  if (contents.isDestroyed()) return;
  contents.removeListener('before-input-event', keyHandler);
  contents.removeListener('input-event', pointerHandler);
}

/** Page input while the tools menu is open dismisses it; Esc is consumed. */
function attachToolsMenuInputGuard(contents: WebContents | null): void {
  releaseToolsMenuInputGuard();
  if (!contents || contents.isDestroyed()) return;
  const keyHandler = (event: ElectronEvent, input: ElectronInput) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault();
      closeToolsMenuOverlay();
    }
  };
  const pointerHandler = (_event: ElectronEvent, input: ElectronInputEvent) => {
    if (
      input.type === 'mouseDown' ||
      input.type === 'mouseUp' ||
      input.type === 'mouseWheel' ||
      input.type === 'contextMenu'
    ) {
      closeToolsMenuOverlay();
    }
  };
  toolsMenuInputGuard = { contents, keyHandler, pointerHandler };
  contents.on('before-input-event', keyHandler);
  contents.on('input-event', pointerHandler);
  contents.once('destroyed', () => {
    if (toolsMenuInputGuard?.contents === contents) toolsMenuInputGuard = null;
  });
}

function configureToolsMenuView(view: WebContentsView): void {
  const contents = view.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, url) => {
    if (url.startsWith(`file://${UI_DIR}`)) return;
    const dev = uiDevServerUrl();
    if (dev && url.startsWith(dev)) return;
    event.preventDefault();
  });
}

function ensureToolsMenuView(): WebContentsView | null {
  if (!win) return null;
  if (toolsMenuView && !toolsMenuView.webContents.isDestroyed()) return toolsMenuView;

  const view = new WebContentsView({
    webPreferences: {
      partition: 'persist:ui',
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
    },
  });
  configureToolsMenuView(view);
  view.setBackgroundColor('#00000000');
  view.setVisible(false);
  toolsMenuView = view;
  toolsMenuViewAttached = false;
  toolsMenuReady = false;
  view.webContents.on('did-finish-load', () => {
    toolsMenuReady = true;
    if (toolsMenuViewAttached && toolsMenuSnapshot) {
      view.webContents.send(EVENTS.toolsMenuSnapshot, toolsMenuSnapshot);
    }
  });
  void loadUiPage(view.webContents, TOOLS_MENU_PAGE).catch((error) => {
    console.warn('[tools-menu] failed to load:', redactText(String(error)));
    if (toolsMenuView === view) toolsMenuView = null;
    toolsMenuViewAttached = false;
    toolsMenuReady = false;
    closeToolsMenuOverlay();
  });
  return view;
}

function positionToolsMenuOverlay(force = false): void {
  if (!win || !toolsMenuView || !toolsMenuSnapshot) return;
  const [width, height] = win.getContentSize();
  const next = computeToolsMenuRect(toolsMenuSnapshot.anchor, toolsMenuSnapshot.items, {
    width,
    height,
  });
  const current = toolsMenuView.getBounds();
  if (
    force ||
    current.x !== next.x ||
    current.y !== next.y ||
    current.width !== next.width ||
    current.height !== next.height
  ) {
    toolsMenuView.setBounds(next);
  }
}

function showToolsMenuOverlay(snapshot: ToolsMenuSnapshot): boolean {
  const w = liveWindow();
  if (!w) return false;
  const view = ensureToolsMenuView();
  if (!view) return false;
  toolsMenuSnapshot = snapshot;
  // Same macOS quirk as the omnibox overlay: refresh the frame before showing.
  positionToolsMenuOverlay(true);
  if (toolsMenuReady) view.webContents.send(EVENTS.toolsMenuSnapshot, snapshot);
  const children = w.contentView.children;
  if (children[children.length - 1] !== view) w.contentView.addChildView(view);
  view.setVisible(true);
  toolsMenuViewAttached = true;
  toolsMenuOpen = true;
  attachToolsMenuInputGuard(activeTab()?.view.webContents ?? null);
  return true;
}

function closeToolsMenuOverlay(notify = true): void {
  if (!toolsMenuOpen && !toolsMenuViewAttached) return;
  releaseToolsMenuInputGuard();
  toolsMenuOpen = false;
  toolsMenuSnapshot = null;
  if (toolsMenuView && !toolsMenuView.webContents.isDestroyed()) {
    toolsMenuView.setVisible(false);
    if (toolsMenuViewAttached) {
      const w = liveWindow();
      try {
        if (w) w.contentView.removeChildView(toolsMenuView);
      } catch {
        // View was not attached.
      }
    }
  }
  toolsMenuViewAttached = false;
  if (notify && chromeView && !chromeView.webContents.isDestroyed()) {
    chromeView.webContents.send(EVENTS.toolsMenuActionEvent, {
      type: 'close',
    } satisfies ToolsMenuAction);
  }
}

function nativeOmniboxKindLabel(kind: OmniboxSuggestion['kind']): string {
  switch (kind) {
    case 'search':
      return nt('omnibox.kind.search');
    case 'url':
      return nt('omnibox.kind.url');
    case 'tab':
      return nt('omnibox.kind.tab');
    case 'history':
      return nt('omnibox.kind.history');
    default:
      return '';
  }
}

/** Drives the native NSView list; the WebContents overlay is the fallback. */
function syncNativeOmnibox(visible: boolean): void {
  if (!nativeOmnibox || omniboxStripId === null || !win) return;
  if (!visible || !omniboxSessionActive || omniboxSuggestions.length === 0 || !omniboxRect) {
    omniboxNativeShown = false;
    try {
      nativeOmnibox.omniboxHide(omniboxStripId);
    } catch {
      // Window may be tearing down; the view goes with it.
    }
    return;
  }
  const [width, height] = win.getContentSize();
  // Native rows are 42pt tall with a 4pt panel inset (keep in sync with the addon).
  const x = Math.max(0, Math.round(omniboxRect.x));
  const rect = {
    x,
    y: Math.round(omniboxRect.y + omniboxRect.height),
    width: Math.min(Math.max(160, Math.round(omniboxRect.width)), width - x),
    height: Math.min(omniboxSuggestions.length * 42 + 8, height),
  };
  try {
    nativeOmnibox.omniboxSetRows(
      omniboxStripId,
      omniboxSuggestions.map((entry) => ({
        title: entry.title,
        subtitle: entry.subtitle,
        kind: nativeOmniboxKindLabel(entry.kind),
      }))
    );
    nativeOmnibox.omniboxSetFrame(omniboxStripId, rect);
    nativeOmnibox.omniboxSetSelected(omniboxStripId, omniboxSelectedIndex);
    nativeOmnibox.omniboxShow(omniboxStripId);
    omniboxNativeShown = true;
  } catch (error) {
    console.warn(
      '[omnibox] native strip update failed:',
      error instanceof Error ? error.message : String(error)
    );
    omniboxNativeShown = false;
  }
}

function acceptOmniboxIndex(index: number): void {
  const suggestion = omniboxSuggestions[index];
  if (!suggestion) return;
  void acceptOmniboxSuggestion(suggestion, false);
}

async function acceptOmniboxSuggestion(
  suggestion: OmniboxSuggestion,
  newTab: boolean
): Promise<IpcResult> {
  endOmniboxSession();
  if (suggestion.kind === 'tab' && suggestion.tabId) {
    return activateTab(suggestion.tabId, true)
      ? { ok: true }
      : { ok: false, error: 'tab-not-found' };
  }
  if (!suggestion.url) return { ok: false, error: 'invalid-suggestion' };
  const typed = suggestion.kind === 'url' && suggestion.id === 'default';
  return navigate(suggestion.url, { newTab, typed });
}

interface OmniboxInputGuard {
  contents: WebContents;
  keyHandler: (event: ElectronEvent, input: ElectronInput) => void;
  pointerHandler: (event: ElectronEvent, input: ElectronInputEvent) => void;
}

let omniboxSessionActive = false;
let omniboxInputGuard: OmniboxInputGuard | null = null;
let lastPageInputAt = 0;

function releaseOmniboxInputGuard(): void {
  if (!omniboxInputGuard) return;
  const { contents, keyHandler, pointerHandler } = omniboxInputGuard;
  omniboxInputGuard = null;
  if (contents.isDestroyed()) return;
  contents.removeListener('before-input-event', keyHandler);
  contents.removeListener('input-event', pointerHandler);
}

function attachOmniboxInputGuard(contents: WebContents | null): void {
  releaseOmniboxInputGuard();
  if (!contents || contents.isDestroyed()) return;
  const userInput = () => {
    lastPageInputAt = Date.now();
    if (omniboxSessionActive) endOmniboxSession();
  };
  const keyHandler = (_event: ElectronEvent, input: ElectronInput) => {
    if (!isPageUserInput(input)) return;
    userInput();
  };
  const pointerHandler = (_event: ElectronEvent, input: ElectronInputEvent) => {
    if (!isPageUserInput(input)) return;
    userInput();
  };
  omniboxInputGuard = { contents, keyHandler, pointerHandler };
  contents.on('before-input-event', keyHandler);
  contents.on('input-event', pointerHandler);
  contents.once('destroyed', () => {
    if (omniboxInputGuard?.contents === contents) omniboxInputGuard = null;
  });
}

function setOmniboxSession(active: boolean): void {
  if (omniboxSessionActive === active) return;
  omniboxSessionActive = active;
  if (active) {
    lastPageInputAt = 0;
    closeToolsMenuOverlay();
    attachOmniboxInputGuard(activeTab()?.view.webContents ?? null);
  } else {
    releaseOmniboxInputGuard();
  }
}

/**
 * Ends the address-editing session explicitly: the overlay hides and the chrome
 * renderer resets its draft. Visibility-only hides (for example a query with
 * no suggestions) use `hideOmniboxOverlay` without ending the session.
 */
function endOmniboxSession(): void {
  setOmniboxSession(false);
  hideOmniboxOverlay();
  if (chromeView && !chromeView.webContents.isDestroyed()) {
    chromeView.webContents.send(EVENTS.omniboxClosed);
  }
}

/**
 * Tears the suggestion overlay down so the next show builds a fresh view.
 * macOS stops routing presses to a WebContentsView after a window zoom cycle,
 * so the overlay must be recreated whenever the window geometry changes.
 */
function resetOmniboxOverlay(): void {
  const view = omniboxView;
  omniboxView = null;
  omniboxViewAttached = false;
  omniboxReady = false;
  if (!view) return;
  try {
    if (win && isViewAttached(view)) win.contentView.removeChildView(view);
  } catch {
    // View was not attached.
  }
  try {
    if (!view.webContents.isDestroyed()) view.webContents.close();
  } catch {
    // Already destroyed.
  }
}

function buildOmniboxResults(query: string): OmniboxResults {
  const trimmed = query.trim();
  const target = resolveOmniboxInput(trimmed, {
    searchEngine: appPreferences.searchEngine,
    searchTemplate: searchEngineTemplate(),
  });
  let history: HistoryEntry[] = [];
  try {
    history = historyStore
      ? trimmed
        ? historyStore.search(trimmed, 50)
        : historyStore.recent(OMNIBOX_MAX_ROWS)
      : [];
  } catch (error) {
    console.warn('[omnibox] history query failed:', redactText(String(error)));
  }
  const tabs: OmniboxTabCandidate[] = pageTabs()
    .filter((tab) => tab.owner === 'user')
    .map((tab) => ({
      id: tab.id,
      title:
        tab.kind === 'internal' ? internalTitleFor(tab) : tab.view.webContents.getTitle() || '',
      url:
        tab.kind === 'internal'
          ? internalUrlForTab(tab)
          : tab.loadingErrorPage
            ? tab.lastFailedUrl
            : displayUrl(tab.view.webContents),
      active: isActiveTab(tab),
    }))
    .filter(
      (tab) =>
        !isUiDevUrl(tab.url) &&
        (isHttpUrl(tab.url) ||
          (isTroveUrl(tab.url) && canonicalTroveUrl(tab.url) !== START_ROUTE_URL))
    );
  const internalRoutes = INTERNAL_ROUTE_IDS.map((id) => ({
    id,
    title: nt(INTERNAL_ROUTES[id].titleKey),
    url: troveUrlForRoute(id),
  }));

  return rankOmniboxSuggestions({
    query: trimmed,
    target,
    engine: appPreferences.searchEngine,
    history,
    tabs,
    internalRoutes,
  });
}

function refreshOmnibox(query: string, rect?: OmniboxRect): OmniboxResults {
  lastOmniboxQuery = query;
  if (rect) omniboxRect = rect;
  const results = buildOmniboxResults(query);
  omniboxSuggestions = results.suggestions;
  omniboxInline = results.inline;
  omniboxSelectedIndex = results.suggestions.length > 0 ? 0 : -1;
  if (omniboxSessionActive && results.suggestions.length > 0) showOmniboxOverlay();
  else hideOmniboxOverlay();
  return results;
}

function layout(): void {
  if (!win || !chromeView) return;
  hideHoverPreview();
  const [width, height] = win.getContentSize();
  const size = { width, height };
  const chatDock = resolveChatPresentation();
  const viewLayout = computeLayout(size, {
    chatDock,
    captureOpen: panelState.captureOpen,
    captureWidth: appPreferences.capturePanelWidth,
    internalTab: activeTabIsInternal(),
  });
  chromeView.setBounds(viewLayout.chrome);
  for (const runtime of tabRuntime.values()) {
    runtime.view.setBounds(viewLayout.content);
  }
  backdropView?.setBounds(viewLayout.backdrop);
  layoutCapturePanel(size);
  if (viewLayout.chatRect) chatSidecar?.updateDockRect(viewLayout.chatRect);
  const glass = glassState();
  mainGlass?.sync(
    glass.active && glass.backend === 'liquid' ? computeGlassRegions(viewLayout, { chatDock }) : []
  );
  if (omniboxViewAttached) {
    positionOmniboxOverlay();
    raiseOmniboxOverlay();
  }
  updatePermissionBubble();
  if (omniboxViewAttached) raiseOmniboxOverlay();
  if (omniboxNativeShown) syncNativeOmnibox(true);
}

/**
 * Safe after `closed`: the JS wrapper of a destroyed BaseWindow stays truthy,
 * so truthiness checks on `win` are not enough — reading `contentView` on it
 * throws "Object has been destroyed".
 */
function liveWindow(): BaseWindow | null {
  return isLiveWindow(win) ? win : null;
}

function isViewAttached(view: View): boolean {
  return isViewAttachedTo(win, view);
}

function dockedChatView(): WebContentsView | null {
  if (!chatSidecar || chatSidecar.currentPresentation() !== 'docked') return null;
  const view = chatSidecar.view;
  return view && !view.webContents.isDestroyed() ? view : null;
}

function contentOverlays(): View[] {
  const overlays: View[] = [];
  const chat = dockedChatView();
  if (chat) overlays.push(chat);
  if (hoverPreviewView && isViewAttached(hoverPreviewView)) overlays.push(hoverPreviewView);
  if (captureViewAttached && captureView) overlays.push(captureView);
  if (omniboxViewAttached && omniboxView) overlays.push(omniboxView);
  if (permissionBubbleAttached && permissionBubbleView) overlays.push(permissionBubbleView);
  if (toolsMenuViewAttached && toolsMenuView) overlays.push(toolsMenuView);
  return overlays;
}

/** First attach goes below any overlay so switching never needs to re-add them. */
function attachContentBelowOverlays(view: WebContentsView): void {
  const w = liveWindow();
  if (!w || isViewAttached(view)) return;
  const children = w.contentView.children;
  const overlays = new Set<View>(contentOverlays());
  const firstOverlay = children.findIndex((child) => overlays.has(child));
  if (firstOverlay === -1) w.contentView.addChildView(view);
  else w.contentView.addChildView(view, firstOverlay);
}

/** Chrome is raised for popovers and dialogs; put it back under the content afterwards. */
function lowerChromeBelowContent(): void {
  const w = liveWindow();
  if (!w || !chromeView || !isViewAttached(chromeView)) return;
  const children = w.contentView.children;
  if (children.indexOf(chromeView) <= 1) return;
  w.contentView.addChildView(chromeView, 1);
}

function contentViewForActiveDestination(): WebContentsView | null {
  return activeTab()?.view ?? null;
}

function attachActiveContent(focus = true): void {
  if (!liveWindow()) return;
  if (!chromePopoverOpen && pendingConfirmations.size === 0) {
    lowerChromeBelowContent();
  }
  const target = contentViewForActiveDestination();
  if (target) attachContentBelowOverlays(target);
  for (const runtime of tabRuntime.values()) {
    if (runtime.view !== target && isViewAttached(runtime.view)) runtime.view.setVisible(false);
  }
  target?.setVisible(true);
  layout();
  if (focus) target?.webContents.focus();
}

function activateTab(id: string, focus = true): boolean {
  const tab = tabById(id);
  if (!tab || !tabModel.activate(id)) return false;
  hideHoverPreview();
  endOmniboxSession();
  closeToolsMenuOverlay();
  if (tab.owner === 'user') {
    lastPageTabId = id;
    if (tab.kind === 'page') lastWebTabId = id;
  }
  attachActiveContent(focus);
  publishActiveTabState(tab);
  broadcastZoom();
  return true;
}

function setTabMuted(id: string, muted: boolean): boolean {
  const tab = tabById(id);
  if (!tab) return false;
  if (tab.muted !== muted) {
    tab.muted = muted;
    tab.view.webContents.setAudioMuted(muted);
  }
  // Muting is deliberately orthogonal to activation: a background tab can be
  // silenced without leaving the page the user is reading.
  publishTabs();
  return true;
}

function attachContent(): void {
  const target =
    (lastPageTabId ? tabById(lastPageTabId) : null) ??
    pageTabs().find((tab) => tab.owner === 'user') ??
    activePageTab();
  if (target) activateTab(target.id, false);
}

async function showError(tab: TabRuntime, url: string, error: string): Promise<void> {
  tab.loadingErrorPage = true;
  tab.lastFailedUrl = url;
  tab.error = error;
  if (isActiveTab(tab)) {
    publishState({ view: 'page', url, error, loading: false, loadProgress: 1 });
  } else {
    publishTabs();
  }
  try {
    await loadErrorPage(tab.view.webContents, url, error);
  } catch {
    // The error page is best-effort; the failed URL stays in the state.
  }
}

async function loadTabUrl(tab: TabRuntime, url: string): Promise<IpcResult> {
  tab.loadingErrorPage = false;
  tab.error = null;
  tab.lastUrl = url;
  if (isActiveTab(tab)) {
    publishState({
      view: 'page',
      url: tab.kind === 'internal' ? url : displayUrl(tab.view.webContents) || url,
      loading: true,
      loadProgress: state.loading ? Math.max(state.loadProgress, 0.08) : 0.08,
      error: null,
    });
  } else {
    publishTabs();
  }
  try {
    await tab.view.webContents.loadURL(url);
    return { ok: true };
  } catch (error) {
    // A failed navigation is often aborted when the error page replaces it.
    // Keep the original error instead of reporting the abort.
    if (tab.loadingErrorPage) return { ok: false, error: 'navigation-failed' };
    const message = String(error);
    // ERR_ABORTED (-3) is a superseded or cancelled navigation (redirects,
    // popups, rapid link clicks), not a page failure. Mirror the did-fail-load
    // handler and keep it out of the user-facing error banner.
    if (message.includes('ERR_ABORTED')) {
      if (isActiveTab(tab)) publishState({ loading: false });
      return { ok: true };
    }
    tab.error = message;
    if (isActiveTab(tab)) {
      publishState({ error: message, loading: false, loadProgress: 1 });
    } else {
      publishTabs();
    }
    return { ok: false, error: message };
  }
}

/**
 * Cross the page/internal trust boundary by replacing the tab's view in place.
 * The tab keeps its id, position, and owner; navigation history starts over.
 */
async function switchTabKind(
  tab: TabRuntime,
  kind: TabRuntime['kind'],
  route: InternalRouteId | null
): Promise<void> {
  if (tab.kind === kind) {
    tab.route = route;
    return;
  }
  await captureManager?.dispose(tab.id);
  resolveTabPermissions(tab.id, tab.partition);

  const wasActive = isActiveTab(tab);
  const previous = tab.view;
  try {
    win?.contentView.removeChildView(previous);
  } catch {
    // View was not attached.
  }

  const view = new WebContentsView({
    webPreferences:
      kind === 'internal' ? internalTabWebPreferences() : contentWebPreferences(tab.partition),
  });
  view.setBackgroundColor('#00000000');
  tab.view = view;
  tab.kind = kind;
  tab.route = route;
  tab.error = null;
  tab.loadingErrorPage = false;
  tab.lastFailedUrl = '';
  tab.lastUrl = '';
  tab.faviconUrl = null;
  tab.audible = false;
  tab.pendingUrl = null;
  tab.recovering = false;
  tab.secure = kind === 'internal';
  if (kind === 'internal') configureInternalTab(tab);
  else configureContentView(tab);
  view.webContents.setAudioMuted(tab.muted);

  if (wasActive) attachActiveContent(false);
  try {
    previous.webContents.close();
  } catch {
    // Already destroyed.
  }
  publishTabs();
}

async function navigateTab(tab: TabRuntime, raw: string): Promise<IpcResult> {
  const url = normalizeNavigationUrl(raw);
  if (!url) return { ok: false, error: 'invalid-url' };
  if (tab.kind !== 'page') await switchTabKind(tab, 'page', null);
  return loadTabUrl(tab, url);
}

async function navigateInternalTab(tab: TabRuntime, raw: string): Promise<IpcResult> {
  const url = canonicalTroveUrl(raw);
  if (!url) return { ok: false, error: 'blocked-scheme' };
  const route = internalRouteForUrl(url)?.id ?? null;
  if (tab.kind !== 'internal') await switchTabKind(tab, 'internal', route);
  else tab.route = route;
  return loadTabUrl(tab, url);
}

async function createInternalTab(
  rawUrl: string,
  afterId?: string | null
): Promise<TabActionResult> {
  const url = canonicalTroveUrl(rawUrl);
  if (!url) return { ok: false, error: 'invalid-url' };
  const route = internalRouteForUrl(url)?.id ?? null;
  const tab = createInternalTabRuntime(route, afterId);
  activateTab(tab.id, true);
  await loadTabUrl(tab, url).catch(() => undefined);
  publishTabs();
  return { ok: true, state: tabState(), info: getSessionInfo() };
}

interface NavigateOptions {
  newTab?: boolean;
  typed?: boolean;
  forceUrl?: boolean;
}

function searchEngineTemplate(): string {
  const template = searchTemplateFor(appPreferences.searchEngine);
  return isValidSearchTemplate(template) ? template : searchTemplateFor(DEFAULT_SEARCH_ENGINE);
}

async function executeOmniboxTarget(
  target: OmniboxTarget,
  options: { typed?: boolean } = {}
): Promise<IpcResult> {
  if (target.kind === 'invalid') {
    return {
      ok: false,
      error: target.reason === 'empty' ? 'empty-input' : 'blocked-scheme',
    };
  }

  if (target.kind === 'start') {
    const tab = activeTab();
    if (target.disposition === 'newTab' || !tab) {
      const created = await createInternalTab(START_ROUTE_URL, tab?.id ?? null);
      return created.ok ? { ok: true } : { ok: false, error: created.error };
    }
    const result = await navigateInternalTab(tab, START_ROUTE_URL);
    if (result.ok) tab.view.webContents.focus();
    return result;
  }

  if (target.kind === 'url' && isTroveUrl(target.url)) {
    if (options.typed !== false && target.url !== START_ROUTE_URL) {
      try {
        historyStore?.recordTyped(target.url);
      } catch (error) {
        console.warn('[omnibox] failed to record typed route:', redactText(String(error)));
      }
    }
    const tab = activeTab();
    if (target.disposition === 'newTab' || !tab) {
      const created = await createInternalTab(target.url, tab?.id ?? null);
      return created.ok ? { ok: true } : { ok: false, error: created.error };
    }
    const result = await navigateInternalTab(tab, target.url);
    if (result.ok) tab.view.webContents.focus();
    return result;
  }

  if (target.kind === 'url' && options.typed !== false) {
    try {
      historyStore?.recordTyped(target.url);
    } catch (error) {
      console.warn('[omnibox] failed to record typed URL:', redactText(String(error)));
    }
  }

  const tab = activeTab();
  if (target.disposition === 'newTab' || !tab) {
    const created = await createPageTab(target.url, 'user', tab?.id ?? null);
    return created.ok ? { ok: true } : { ok: false, error: created.error };
  }
  const result = await navigateTab(tab, target.url);
  if (result.ok) tab.view.webContents.focus();
  return result;
}

async function navigate(raw: string, options: NavigateOptions = {}): Promise<IpcResult> {
  const trimmed = String(raw ?? '').trim();
  if (isTroveUrl(trimmed)) {
    const url = canonicalTroveUrl(trimmed);
    if (!url) return { ok: false, error: 'invalid-url' };
    if (options.typed !== false && url !== START_ROUTE_URL) {
      try {
        historyStore?.recordTyped(url);
      } catch (error) {
        console.warn('[omnibox] failed to record typed route:', redactText(String(error)));
      }
    }
    const tab = activeTab();
    if (options.newTab || !tab) {
      const created = await createInternalTab(url, tab?.id ?? null);
      return created.ok ? { ok: true } : { ok: false, error: created.error };
    }
    const result = await navigateInternalTab(tab, url);
    if (result.ok) tab.view.webContents.focus();
    return result;
  }
  const target = resolveOmniboxInput(raw, {
    searchEngine: appPreferences.searchEngine,
    searchTemplate: searchEngineTemplate(),
    newTab: options.newTab,
    forceUrl: options.forceUrl,
  });
  return executeOmniboxTarget(target, { typed: options.typed });
}

function back(): void {
  const tab = activeTab();
  if (!tab) return;
  tab.loadingErrorPage = false;
  const contents = tab.view.webContents;
  if (contents.navigationHistory.canGoBack()) {
    contents.navigationHistory.goBack();
  }
}

function forward(): void {
  const tab = activeTab();
  if (!tab) return;
  tab.loadingErrorPage = false;
  const contents = tab.view.webContents;
  if (contents.navigationHistory.canGoForward()) {
    contents.navigationHistory.goForward();
  }
}

function reload(): void {
  const tab = activeTab();
  if (!tab) return;
  if (tab.loadingErrorPage) {
    const target = tab.lastFailedUrl;
    tab.loadingErrorPage = false;
    if (target) {
      void navigateTab(tab, target);
      return;
    }
  }
  tab.view.webContents.reload();
}

function stop(): void {
  activeContent()?.webContents.stop();
}

function toggleDevTools(): void {
  const contents = activeContent()?.webContents;
  if (!contents) return;
  if (contents.isDevToolsOpened()) {
    contents.closeDevTools();
  } else {
    contents.openDevTools({ mode: 'detach' });
  }
}

function zoomStateOf(contents: WebContents): ZoomState {
  const level = contents.getZoomLevel();
  return { level, percent: Math.round(Math.pow(1.2, level) * 100) };
}

function broadcastZoom(): void {
  const contents = activeContent()?.webContents;
  if (!contents) return;
  chromeView?.webContents.send(EVENTS.zoom, zoomStateOf(contents));
}

function applyZoom(delta: number | null): ZoomState | null {
  const contents = activeContent()?.webContents;
  if (!contents) return null;
  const level =
    delta === null
      ? 0
      : Math.max(-5, Math.min(5, Math.round((contents.getZoomLevel() + delta) * 100) / 100));
  contents.setZoomLevel(level);
  const zoom = zoomStateOf(contents);
  chromeView?.webContents.send(EVENTS.zoom, zoom);
  return zoom;
}

function zoomIn(): void {
  applyZoom(0.5);
}

function zoomOut(): void {
  applyZoom(-0.5);
}

function zoomReset(): void {
  applyZoom(null);
}

/** (Re)build the application menu so it follows the current interface locale. */
function installMenu(): void {
  installApplicationMenu(
    {
      focusAddressBar,
      back,
      forward,
      reload,
      stop,
      toggleDevTools,
      zoomIn,
      zoomOut,
      zoomReset,
      newTab: () => void menuNewTab(),
      newTabToRight: () => void menuNewTabToRight(),
      duplicateTab: () => void menuDuplicateTab(),
      closeTab: () => void menuCloseTab(),
      closeOtherTabs: () => void menuCloseAround('others'),
      closeTabsToLeft: () => void menuCloseAround('left'),
      closeTabsToRight: () => void menuCloseAround('right'),
      reopenClosedTab: () => void menuReopenClosedTab(),
      closeWindow: menuCloseWindow,
      jumpToTab: jumpToTabPosition,
      jumpToLastTab: () => jumpToTabPosition(0),
      nextTab: () => cycleTab(1),
      previousTab: () => cycleTab(-1),
      openInternalRoute: (route) => openInternalRoute(route),
    },
    nt
  );
}

const KEYCHAIN_ERROR_KEYS: Record<KeychainFailureReason, MessageKey> = {
  unavailable: 'native.keychain.unavailable',
  'not-found': 'native.keychain.notFound',
  denied: 'native.keychain.denied',
  timeout: 'native.keychain.timeout',
  failed: 'native.keychain.failed',
};

function showKeychainError(reason: KeychainFailureReason): void {
  const options = {
    type: 'warning' as const,
    title: nt('native.keychain.title'),
    message: nt(KEYCHAIN_ERROR_KEYS[reason]),
    buttons: [nt('common.close')],
  };
  if (win) void dialog.showMessageBox(win, options);
  else void dialog.showMessageBox(options);
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

function keychainLabels(): KeychainAutofillLabels {
  return {
    fill: nt('native.context.keychainFill'),
    noAccounts: nt('native.context.keychainNoAccounts'),
    loading: nt('common.loading'),
    denied: nt('native.keychain.denied'),
    notFound: nt('native.keychain.notFound'),
    timeout: nt('native.keychain.timeout'),
    unavailable: nt('native.keychain.unavailable'),
    failed: nt('native.keychain.failed'),
  };
}

function keychainEnabledFor(tab: TabRuntime | null): boolean {
  return Boolean(
    tab &&
    tab.kind === 'page' &&
    tab.owner === 'user' &&
    appPreferences.keychainAutofill &&
    keychainAutofillAvailable()
  );
}

function pageTabForSender(sender: WebContents): TabRuntime | null {
  for (const tab of tabRuntime.values()) {
    if (tab.kind === 'page' && tab.view.webContents === sender) return tab;
  }
  return null;
}

function broadcastKeychainAutofill(): void {
  const labels = keychainLabels();
  for (const tab of webTabs()) {
    tab.view.webContents.send(EVENTS.keychainAutofillChanged, {
      enabled: keychainEnabledFor(tab),
      labels,
    } satisfies KeychainAutofillState);
  }
}

function readStringField(raw: unknown, key: string, max = 320): string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return '';
  const value = (raw as Record<string, unknown>)[key];
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function keychainMenuEnabled(tab: TabRuntime, params: ContextMenuParams): boolean {
  return keychainFillEligible({
    enabled: appPreferences.keychainAutofill && keychainAutofillAvailable(),
    tabKind: tab.kind,
    owner: tab.owner,
    url: tab.view.webContents.getURL(),
    formControlType: params.formControlType,
  });
}

async function keychainContextItems(
  tab: TabRuntime,
  params: ContextMenuParams
): Promise<MenuItemConstructorOptions[]> {
  const host = parseHttpsHost(tab.view.webContents.getURL());
  if (!host) return [];
  const mainFrame = tab.view.webContents.mainFrame;
  const frame = params.frame && !params.frame.detached ? params.frame : mainFrame;
  const point = frame === mainFrame ? { x: params.x, y: params.y } : null;
  const pageUsername = await withTimeout(probeFormUsername(frame, point), 800, null);
  const accounts = mergeAccountCandidates(pageUsername, credentialsIndex().list(host));
  if (accounts.length === 0) {
    return [{ label: nt('native.context.keychainNoAccounts'), enabled: false }];
  }
  return [
    {
      label: nt('native.context.keychainFill'),
      submenu: accounts.map((account) => ({
        label: account,
        click: () => {
          void fillKeychainCredential(frame, host, account, point);
        },
      })),
    },
  ];
}

async function fillKeychainCredential(
  frame: WebFrameMain,
  host: string,
  account: string,
  point: { x: number; y: number } | null
): Promise<void> {
  let reason: KeychainFailureReason = 'not-found';
  for (const server of keychainServersForHost(host)) {
    const result = await readKeychainCredential(server, account);
    if (result.ok) {
      const filled = await executeCredentialFill(
        frame,
        { username: account, password: result.password },
        point
      );
      if (!filled) {
        showKeychainError('failed');
        return;
      }
      credentialsIndex().add(host, account);
      return;
    }
    reason = result.reason;
    if (result.reason !== 'not-found') break;
  }
  showKeychainError(reason);
}

function popupPageContextMenu(
  tab: TabRuntime,
  params: ContextMenuParams,
  keychainItems: MenuItemConstructorOptions[] | null,
  pointerCandidate: MediaCandidate | null
): void {
  const contents = tab.view.webContents;
  const template: MenuItemConstructorOptions[] = [];

  if (keychainItems && keychainItems.length > 0) {
    template.push(...keychainItems, { type: 'separator' });
  }

  if (params.linkURL) {
    template.push(
      {
        label: nt('native.context.openLink'),
        click: () => void navigateTab(tab, params.linkURL),
      },
      {
        label: nt('native.context.copyLink'),
        click: () => clipboard.writeText(params.linkURL),
      },
      { type: 'separator' }
    );
  }

  if (pointerCandidate) {
    template.push({
      label: nt('native.context.saveToLibrary'),
      click: () => {
        const target = captureTargetForTab(tab.id);
        if (!target || !captureManager) return;
        void captureManager
          .savePointerSource(tab.id, target, pointerCandidate)
          .catch(() => undefined);
      },
    });
  }

  if (params.isEditable) {
    template.push(
      { label: nt('native.context.cut'), click: () => contents.cut() },
      { label: nt('native.context.copy'), click: () => contents.copy() },
      { label: nt('native.context.paste'), click: () => contents.paste() },
      { label: nt('native.context.selectAll'), click: () => contents.selectAll() }
    );
  } else if (params.selectionText) {
    template.push({ label: nt('native.context.copy'), click: () => contents.copy() });
  }
  if (template.length > 0) template.push({ type: 'separator' });

  template.push(
    {
      label: nt('native.context.back'),
      enabled: contents.navigationHistory.canGoBack(),
      click: () => contents.navigationHistory.goBack(),
    },
    {
      label: nt('native.context.forward'),
      enabled: contents.navigationHistory.canGoForward(),
      click: () => contents.navigationHistory.goForward(),
    },
    { label: nt('native.context.reload'), click: () => contents.reload() },
    { type: 'separator' },
    {
      label: nt('native.context.inspect'),
      click: () => {
        if (!contents.isDevToolsOpened()) contents.openDevTools({ mode: 'detach' });
        contents.inspectElement(params.x, params.y);
      },
    },
    {
      label: nt('native.context.devtools'),
      click: () => {
        if (contents.isDevToolsOpened()) contents.closeDevTools();
        else contents.openDevTools({ mode: 'detach' });
      },
    }
  );

  Menu.buildFromTemplate(template).popup({ window: win ?? undefined });
}

function fallbackPointerCandidate(
  tab: TabRuntime,
  params: ContextMenuParams
): MediaCandidate | null {
  if (!params.srcURL) return null;
  if (
    params.mediaType !== 'image' &&
    params.mediaType !== 'video' &&
    params.mediaType !== 'audio'
  ) {
    return null;
  }
  return {
    id: `pointer:${params.srcURL}`,
    kind: params.mediaType,
    url: params.srcURL,
    pageUrl: tab.view.webContents.getURL(),
  };
}

async function resolvePointerCandidate(
  tab: TabRuntime,
  params: ContextMenuParams
): Promise<MediaCandidate | null> {
  try {
    const probe = (await tab.view.webContents.executeJavaScript(
      buildPointerMediaScript(params.x, params.y)
    )) as PointerMediaProbe | null;
    const candidate = pickPointerMedia(probe);
    if (candidate) return { ...candidate, pageUrl: tab.view.webContents.getURL() };
  } catch {
    // Fall through to the native media source below.
  }
  return fallbackPointerCandidate(tab, params);
}

function showPageContextMenu(tab: TabRuntime, params: ContextMenuParams): void {
  const keychain = keychainMenuEnabled(tab, params)
    ? keychainContextItems(tab, params)
    : Promise.resolve(null);
  void Promise.all([keychain, resolvePointerCandidate(tab, params)])
    .then(([items, candidate]) => popupPageContextMenu(tab, params, items, candidate))
    .catch(() => popupPageContextMenu(tab, params, null, fallbackPointerCandidate(tab, params)));
}

/**
 * Native menu for a tab in the strip, opened at the pointer. It acts on the
 * right-clicked tab and never activates it, so a background tab's menu cannot
 * change what the user is reading.
 */
function showTabContextMenu(tabId: string, x: number, y: number): void {
  const tab = tabById(tabId);
  if (!tab || !win) return;
  const url = pageUrlForSession(tab);
  const closable = tabClosable(tab);

  const template: MenuItemConstructorOptions[] = [
    {
      label: nt('native.menu.newTabToRight'),
      click: () => void createPageTab(null, 'user', tabId),
    },
    { label: nt('native.menu.duplicateTab'), click: () => void duplicateTab(tabId) },
    { type: 'separator' },
    {
      label: tab.muted ? nt('native.menu.unmuteTab') : nt('native.menu.muteTab'),
      click: () => setTabMuted(tabId, !tab.muted),
    },
    {
      label: nt('native.menu.copyAddress'),
      enabled: Boolean(url),
      click: () => clipboard.writeText(url ?? ''),
    },
    { type: 'separator' },
    { label: nt('native.menu.closeOtherTabs'), click: () => void closeTabsAround(tabId, 'others') },
    { label: nt('native.menu.closeTabsToLeft'), click: () => void closeTabsAround(tabId, 'left') },
    {
      label: nt('native.menu.closeTabsToRight'),
      click: () => void closeTabsAround(tabId, 'right'),
    },
    {
      label: nt('native.menu.closeTab'),
      enabled: closable,
      click: () => void closeTab(tabId),
    },
  ];

  Menu.buildFromTemplate(template).popup({ window: win, x, y });
}

function focusAddressBar(): void {
  chromeView?.webContents.focus();
  chromeView?.webContents.send(EVENTS.focusAddressBar);
}

function wireShortcuts(view: WebContentsView): void {
  view.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;

    const modifier = process.platform === 'darwin' ? input.meta : input.control;
    if (!modifier) return;

    const key = input.key.toLowerCase();
    if (key === 'l' && !input.shift) {
      event.preventDefault();
      focusAddressBar();
    } else if (key === 'r' && !input.shift) {
      event.preventDefault();
      reload();
    } else if (key === '[') {
      event.preventDefault();
      back();
    } else if (key === ']') {
      event.preventDefault();
      forward();
    } else if (key === 'i' && input.shift) {
      event.preventDefault();
      toggleDevTools();
    } else if (key === 'f' && !input.shift) {
      event.preventDefault();
      chromeView?.webContents.focus();
      chromeView?.webContents.send(EVENTS.focusFind);
    } else if (key === '=' || key === '+') {
      event.preventDefault();
      zoomIn();
    } else if (key === '-') {
      event.preventDefault();
      zoomOut();
    } else if (key === '0') {
      event.preventDefault();
      zoomReset();
    }
  });
}

function wireContentEvents(tab: TabRuntime): void {
  const contents = tab.view.webContents;

  contents.on('focus', () => {
    if (!isActiveTab(tab)) return;
    const action = omniboxFocusAction({
      sessionActive: omniboxSessionActive,
      lastPageInputAt,
      now: Date.now(),
    });
    if (action === 'end-session') endOmniboxSession();
    else if (action === 'reclaim-focus') chromeView?.webContents.focus();
  });

  contents.on('did-start-loading', () => {
    if (isActiveTab(tab)) closeToolsMenuOverlay();
    if (tab.loadingErrorPage) {
      publishTabs();
      return;
    }
    tab.error = null;
    if (isActiveTab(tab)) {
      publishState({
        view: 'page',
        loading: true,
        loadProgress: state.loading ? state.loadProgress : 0.08,
        error: null,
      });
    } else {
      publishTabs();
    }
  });

  contents.on('did-start-navigation', (_event, url, isInPlace, isMainFrame) => {
    if (!isMainFrame || isInPlace) return;
    resolveTabPermissions(tab.id, tab.partition);
    tab.pendingUrl = url;
    publishTabs();
  });

  contents.on('did-stop-loading', () => {
    tab.pendingUrl = null;
    if (!isActiveTab(tab)) {
      publishTabs();
      return;
    }
    publishState({ loading: false, loadProgress: 1 });
    if (!tab.loadingErrorPage) refreshNavigationState();
  });

  contents.on('did-navigate', (_event, url) => {
    tab.lastUrl = url;
    tab.pendingUrl = null;
    if (tab.kind === 'internal') {
      const route = internalRouteForUrl(url)?.id ?? null;
      if (route !== tab.route) tab.route = route;
    }
    if (tab.loadingErrorPage) {
      publishTabs();
      return;
    }
    recordHistoryVisit(tab, url);
    installPortraitViewerTab(tab);
    if (isActiveTab(tab)) {
      publishState({ url: displayUrl(contents), loadProgress: 0.55 });
      refreshNavigationState();
    } else {
      publishTabs();
    }
  });

  contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (!isMainFrame || tab.loadingErrorPage) return;
    tab.lastUrl = url;
    if (isActiveTab(tab)) {
      publishState({ url: displayUrl(contents) });
      refreshNavigationState();
    } else {
      publishTabs();
    }
  });

  contents.on('page-title-updated', (_event, title) => {
    recordHistoryTitle(tab, tab.lastUrl || contents.getURL(), title);
    if (isActiveTab(tab)) publishState({ title });
    else publishTabs();
  });

  contents.on('audio-state-changed', (event) => {
    if (tab.audible === event.audible) return;
    tab.audible = event.audible;
    publishTabs();
  });

  contents.on('page-favicon-updated', (_event, favicons) => {
    const candidate = pickFaviconCandidate(favicons);
    if (candidate === tab.faviconUrl) return;
    tab.faviconUrl = candidate;
    publishTabs();
  });

  contents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || tab.loadingErrorPage) return;
    tab.pendingUrl = null;
    void showError(tab, url, `${code} ${description}`);
  });

  contents.on('dom-ready', () => {
    if (isActiveTab(tab) && !tab.loadingErrorPage) publishState({ loadProgress: 0.75 });
    void contents
      .executeJavaScript(
        `(() => {
          if (window.__copilotInputProbe) return;
          window.__copilotInputProbe = true;
          window.addEventListener('pointerdown', () => {
            console.log('__copilot_user_input__');
          }, true);
        })()`,
        false
      )
      .catch(() => undefined);
  });

  contents.on('did-frame-finish-load', (_event, isMainFrame) => {
    if (!isMainFrame) return;
    if (isActiveTab(tab) && !tab.loadingErrorPage) publishState({ loadProgress: 0.92 });
  });

  contents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') return;
    if (agentRunTargetTabId !== tab.id) return;
    if (agentRunManager?.getActiveRun()?.status !== 'running') return;
    void agentRunManager.requestTakeover(undefined, 'user-input').catch(() => undefined);
  });

  contents.on('console-message', (_event, _level, message) => {
    if (!message.includes('__copilot_user_input__')) return;
    if (agentRunTargetTabId !== tab.id) return;
    if (agentRunManager?.getActiveRun()?.status !== 'running') return;
    void agentRunManager.requestTakeover(undefined, 'user-input').catch(() => undefined);
  });

  contents.on('found-in-page', (_event, result) => {
    if (!isActiveTab(tab)) return;
    chromeView?.webContents.send(EVENTS.findResult, {
      activeTabId: tab.id,
      requestId: result.requestId,
      matches: result.matches,
      activeMatchOrdinal: result.activeMatchOrdinal,
      finalUpdate: result.finalUpdate,
    });
  });

  contents.on('context-menu', (_event, params) => {
    if (!isActiveTab(tab)) return;
    showPageContextMenu(tab, params);
  });

  contents.on('render-process-gone', (_event, details) => {
    if (tab.view.webContents !== contents) return;
    if (details.reason === 'clean-exit') return;
    console.warn(`[tabs] renderer gone (${details.reason}); recovering ${tab.id}`);
    void recoverTab(tab, details.reason);
  });
}

function configureContentView(tab: TabRuntime): void {
  hardenContentView(
    tab.view,
    (url) => void navigateTab(tab, url),
    (url) => void createInternalTab(url, tab.id)
  );
  tab.view.webContents.on('will-navigate', (event, url) => {
    if (!isTroveUrl(url)) return;
    event.preventDefault();
    void createInternalTab(url, tab.id);
  });
  wireContentEvents(tab);
  wireShortcuts(tab.view);
  // Muting belongs to the WebContents, so a replacement view (renderer recovery)
  // has to be re-muted from the intent stored on the runtime.
  tab.view.webContents.setAudioMuted(tab.muted);
}

async function recoverTab(tab: TabRuntime, reason: string): Promise<void> {
  if (tab.recovering) return;
  tab.recovering = true;
  writeCrashLog({
    level: 'err',
    process: 'renderer',
    message: `tab ${tab.id} renderer recovery (reason ${reason})`,
  });

  const wasActive = isActiveTab(tab);
  const target =
    (tab.loadingErrorPage ? tab.lastFailedUrl : tab.lastUrl) ||
    (() => {
      try {
        return tab.view.webContents.getURL();
      } catch {
        return '';
      }
    })();

  try {
    win?.contentView.removeChildView(tab.view);
  } catch {
    // View was not attached.
  }
  try {
    tab.view.webContents.close();
  } catch {
    // Already destroyed.
  }

  const next = new WebContentsView({
    webPreferences:
      tab.kind === 'internal' ? internalTabWebPreferences() : contentWebPreferences(tab.partition),
  });
  next.setBackgroundColor('#00000000');
  tab.view = next;
  tab.error = `renderer-crashed: ${reason}`;
  tab.loadingErrorPage = false;
  if (tab.kind === 'internal') configureInternalTab(tab);
  else configureContentView(tab);

  if (wasActive) {
    attachActiveContent(true);
    const fallbackTarget =
      target || (tab.kind === 'internal' ? START_ROUTE_URL : uiPageUrl(START_PAGE));
    tab.lastUrl = fallbackTarget;
    publishState({
      view: 'page',
      url: fallbackTarget.startsWith('file:') ? '' : fallbackTarget,
      loading: true,
      error: null,
    });
    if (fallbackTarget) void next.webContents.loadURL(fallbackTarget).catch(() => undefined);
  } else {
    layout();
    publishTabs();
    const fallbackTarget =
      target || (tab.kind === 'internal' ? START_ROUTE_URL : uiPageUrl(START_PAGE));
    tab.lastUrl = fallbackTarget;
    if (fallbackTarget) void next.webContents.loadURL(fallbackTarget).catch(() => undefined);
  }

  setTimeout(() => {
    tab.recovering = false;
  }, 1000);
}

function parseAgentStartInput(
  raw: unknown
): { goal: string; targetUrl: string | null } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'invalid-input' };
  }
  const record = raw as Record<string, unknown>;
  const goal = typeof record.goal === 'string' ? record.goal.trim() : '';
  if (goal.length === 0) return { error: 'goal-required' };
  if (goal.length > 2000) return { error: 'goal-too-long' };

  let targetUrl: string | null = null;
  if (typeof record.targetUrl === 'string' && record.targetUrl.trim()) {
    const rawTarget = record.targetUrl.trim();
    if (rawTarget.length > 2048) return { error: 'target-url-too-long' };
    targetUrl = normalizeNavigationUrl(rawTarget);
    if (!targetUrl) return { error: 'invalid-target-url' };
    const url = new URL(targetUrl);
    if (url.username || url.password) return { error: 'invalid-target-url' };
  } else {
    const page = activePageTab();
    const fallback = page?.view.webContents.getURL() || '';
    targetUrl = fallback ? normalizeNavigationUrl(fallback) : null;
  }

  return { goal, targetUrl };
}

function getSessionInfo(): SessionInfo {
  return {
    view: 'page',
    profile: agentProfile,
    sharedPartition: SHARED_PARTITION,
    agentPartition,
  };
}

async function setAgentProfile(profile: AgentProfile): Promise<void> {
  if (captureManager) {
    await captureManager.stopAll();
  }

  const previousPartition = agentPartition;
  for (const tab of pageTabs().filter((entry) => entry.owner === 'agent')) {
    await closeTab(tab.id, 'user');
  }
  agentRunTargetTabId = null;

  if (previousPartition !== SHARED_PARTITION) {
    const oldSession = session.fromPartition(previousPartition);
    await oldSession.clearStorageData().catch(() => undefined);
    await oldSession.clearCache().catch(() => undefined);
    disposePermissionQueue(previousPartition);
  }

  agentProfile = profile;
  agentPartition = agentPartitionFor(profile, createIsolatedId());

  if (profile === 'isolated') {
    hardenWebSession(agentPartition, permissionQueueFor(agentPartition));
    registerMediaProtocol(session.fromPartition(agentPartition).protocol, () => {
      return backendManager?.getInfo().workspacePath;
    });
  }

  publishTabs();
}

function ensureAgentRunTab(): TabRuntime | null {
  if (agentProfile !== 'isolated') {
    return activePageTab();
  }
  let tab = pageTabs().find(
    (entry) => entry.owner === 'agent' && entry.partition === agentPartition
  );
  if (!tab) {
    tab = createTabRuntime(agentPartition, true, 'agent');
  }
  activateTab(tab.id, true);
  return tab;
}

const INTERNAL_PARTITION = 'persist:ui';

function internalTabWebPreferences() {
  return {
    partition: INTERNAL_PARTITION,
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: false,
    webviewTag: false,
  };
}

function createTabRuntime(
  partition: string,
  closable: boolean,
  owner: 'user' | 'agent' = 'user',
  afterId?: string | null
): TabRuntime {
  const id = `tab-${createIsolatedId()}`;
  const view = new WebContentsView({
    webPreferences: contentWebPreferences(partition),
  });
  view.setBackgroundColor('#00000000');
  tabModel.add({ id, closable }, afterId ?? null);
  const runtime: TabRuntime = {
    id,
    kind: 'page',
    route: null,
    owner,
    partition,
    view,
    error: null,
    loadingErrorPage: false,
    lastFailedUrl: '',
    lastUrl: '',
    recovering: false,
    faviconUrl: null,
    audible: false,
    muted: false,
    secure: true,
    pendingUrl: null,
  };
  tabRuntime.set(id, runtime);
  configureContentView(runtime);
  return runtime;
}

function createInternalTabRuntime(
  route: InternalRouteId | null,
  afterId?: string | null
): TabRuntime {
  const id = `tab-${createIsolatedId()}`;
  const view = new WebContentsView({ webPreferences: internalTabWebPreferences() });
  view.setBackgroundColor('#00000000');
  tabModel.add({ id, closable: true }, afterId ?? null);
  const runtime: TabRuntime = {
    id,
    kind: 'internal',
    route,
    owner: 'user',
    partition: INTERNAL_PARTITION,
    view,
    error: null,
    loadingErrorPage: false,
    lastFailedUrl: '',
    lastUrl: route ? `${troveUrlForRoute(route)}` : '',
    recovering: false,
    faviconUrl: null,
    audible: false,
    muted: false,
    secure: true,
    pendingUrl: null,
  };
  tabRuntime.set(id, runtime);
  configureInternalTab(runtime);
  return runtime;
}

function troveUrlForRoute(route: InternalRouteId): string {
  return `trove://${INTERNAL_ROUTES[route].host}/`;
}

function configureInternalTab(tab: TabRuntime): void {
  const contents = tab.view.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    if (isTroveUrl(url)) void createInternalTab(url, tab.id);
    else if (isHttpUrl(url)) void createPageTab(url, 'user', tab.id);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (isTroveUrl(url)) return;
    event.preventDefault();
    if (isHttpUrl(url)) void createPageTab(url, 'user', tab.id);
  });
  wireContentEvents(tab);
  wireShortcuts(tab.view);
}

async function createPageTab(
  rawUrl: string | null,
  owner: 'user' | 'agent' = 'user',
  afterId?: string | null
): Promise<TabActionResult> {
  let target: string | null = null;
  if (rawUrl && rawUrl.trim()) {
    target = normalizeNavigationUrl(rawUrl);
    if (!target) return { ok: false, error: 'invalid-url' };
  }

  const tab = createTabRuntime(SHARED_PARTITION, true, owner, afterId);
  activateTab(tab.id, true);

  try {
    if (target) await navigateTab(tab, target);
    else await loadUiPage(tab.view.webContents, START_PAGE);
  } catch (error) {
    await showError(tab, target ?? uiPageUrl(START_PAGE), String(error));
  }
  publishTabs();
  return { ok: true, state: tabState(), info: getSessionInfo() };
}

async function confirmUserTabClose(tab: TabRuntime): Promise<boolean> {
  if (!win) return false;
  const title = tab.view.webContents.getTitle() || tab.lastUrl || tab.id;
  return requestConfirmation(
    nt('native.dialog.agentCloseTitle'),
    nt('native.dialog.agentCloseMessage', { title }),
    nt('native.dialog.agentCloseAllow'),
    nt('native.dialog.agentCloseDeny')
  );
}

async function closeTab(
  tabId: string,
  initiator: 'user' | 'agent' = 'user'
): Promise<TabActionResult> {
  const tab = tabById(tabId);
  if (!tab) return { ok: false, error: 'tab-not-found' };
  if (!tabClosable(tab)) {
    return {
      ok: false,
      error: 'last-tab',
    };
  }
  if (initiator === 'agent' && tab.owner === 'user') {
    const confirmed = await confirmUserTabClose(tab);
    if (!confirmed) return { ok: false, error: 'user-tab-close-denied' };
  }

  const wasActive = isActiveTab(tab);
  await captureManager?.dispose(tabId);
  resolveTabPermissions(tabId, tab.partition);

  if (tabModel.pageCount() === 1) {
    const replacement = await createInternalTab(START_ROUTE_URL);
    if (!replacement.ok) return { ok: false, error: replacement.error };
  }

  reopenStack.push(tab.owner === 'user' ? tabSessionEntry(tab) : null);

  try {
    win?.contentView.removeChildView(tab.view);
  } catch {
    // View was not attached.
  }
  try {
    tab.view.webContents.close();
  } catch {
    // Ignore close failures.
  }

  tabRuntime.delete(tabId);
  const removal = tabModel.remove(tabId);
  if (lastPageTabId === tabId) lastPageTabId = tabModel.firstPageId();
  if (lastWebTabId === tabId) lastWebTabId = webTabs()[0]?.id ?? null;

  if (wasActive && removal?.activeId) {
    attachActiveContent(true);
    const next = activeTab();
    if (next) publishActiveTabState(next);
    else publishTabs();
  } else {
    publishTabs();
  }

  return { ok: true, state: tabState(), info: getSessionInfo() };
}

async function duplicateTab(tabId: string): Promise<TabActionResult> {
  const source = tabById(tabId);
  if (!source) return { ok: false, error: 'tab-not-found' };
  if (source.kind === 'internal') {
    return createInternalTab(internalUrlForTab(source), source.id);
  }
  return createPageTab(pageUrlForSession(source), 'user', source.id);
}

async function reopenClosedTab(): Promise<TabActionResult> {
  const entry = reopenStack.pop();
  if (!entry) return { ok: false, error: 'nothing-to-reopen' };
  const result =
    entry.kind === 'internal' ? await createInternalTab(entry.url) : await createPageTab(entry.url);
  if (!result.ok) reopenStack.push(entry);
  return result;
}

type TabCloseScope = 'others' | 'left' | 'right';

/**
 * Relative close re-checks closable tabs as it goes, so the tab the model
 * protects (a sole start-page tab) survives a "close others" from the strip.
 */
async function closeTabsAround(tabId: string, scope: TabCloseScope): Promise<TabActionResult> {
  const order = tabModel.list();
  const anchor = order.findIndex((record) => record.id === tabId);
  if (anchor < 0) return { ok: false, error: 'tab-not-found' };
  const targets =
    scope === 'others'
      ? order.filter((_, index) => index !== anchor)
      : scope === 'left'
        ? order.slice(0, anchor)
        : order.slice(anchor + 1);

  let failed: TabActionResult | null = null;
  for (const target of targets) {
    const runtime = tabById(target.id);
    if (!runtime || !tabClosable(runtime)) continue;
    const result = await closeTab(target.id);
    if (!result.ok && result.error !== 'last-tab') failed = result;
  }
  publishTabs();
  return failed ?? { ok: true, state: tabState(), info: getSessionInfo() };
}

function stripTabIds(): string[] {
  return tabModel.list().map((record) => record.id);
}

function jumpToTabPosition(position: number): void {
  const ids = stripTabIds();
  const target = position === 0 ? ids[ids.length - 1] : ids[position - 1];
  if (target) activateTab(target, true);
}

function cycleTab(delta: 1 | -1): void {
  const ids = stripTabIds();
  if (ids.length === 0) return;
  const current = ids.indexOf(tabModel.activeId ?? '');
  const next = current < 0 ? 0 : (current + delta + ids.length) % ids.length;
  const target = ids[next];
  if (target) activateTab(target, true);
}

function openInternalRoute(route: InternalRouteId): void {
  void createInternalTab(troveUrlForRoute(route), activeTab()?.id ?? null);
}

async function menuNewTab(): Promise<void> {
  await createInternalTab(START_ROUTE_URL);
}

async function menuNewTabToRight(): Promise<void> {
  await createInternalTab(START_ROUTE_URL, activeTab()?.id ?? null);
}

async function menuCloseTab(): Promise<void> {
  const tab = activeTab();
  if (tab) await closeTab(tab.id);
}

async function menuCloseAround(scope: TabCloseScope): Promise<void> {
  const tab = activeTab();
  if (tab) await closeTabsAround(tab.id, scope);
}

function menuCloseWindow(): void {
  win?.close();
}

async function menuReopenClosedTab(): Promise<void> {
  await reopenClosedTab();
}

async function menuDuplicateTab(): Promise<void> {
  const tab = activeTab();
  if (tab) await duplicateTab(tab.id);
}

function registerIpc(): void {
  if (ipcRegistered) return;
  ipcRegistered = true;

  const isBaseTrusted = (sender: unknown): boolean => {
    if (sender === chromeView?.webContents) return true;
    if (sender === captureView?.webContents) return true;
    for (const runtime of tabRuntime.values()) {
      if (runtime.kind !== 'internal') continue;
      if (!runtime.view.webContents.isDestroyed() && sender === runtime.view.webContents) {
        return true;
      }
    }
    return false;
  };

  const isTrusted = (event: IpcMainInvokeEvent): boolean => isBaseTrusted(event.sender);

  const isChatTrusted = (event: IpcMainInvokeEvent): boolean =>
    isChatSenderTrusted(event.sender, isBaseTrusted, chatSidecar?.view?.webContents);

  const isOmniboxSender = (event: IpcMainInvokeEvent): boolean =>
    event.sender === chromeView?.webContents || event.sender === omniboxView?.webContents;

  const isPermissionBubbleSender = (event: IpcMainInvokeEvent): boolean =>
    event.sender === permissionBubbleView?.webContents;

  const readOmniboxRect = (raw: unknown): OmniboxRect | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const value = raw as Record<string, unknown>;
    const { x, y, width, height } = value;
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      ![x, y, width, height].every((item) => Number.isFinite(item))
    ) {
      return null;
    }
    return { x, y, width, height };
  };

  ipcMain.handle(IPC.navigate, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (typeof raw === 'string') return navigate(raw);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-url' };
    }
    const record = raw as Record<string, unknown>;
    if (typeof record.url !== 'string') return { ok: false, error: 'invalid-url' };
    return navigate(record.url, {
      newTab: record.newTab === true,
      forceUrl: record.forceUrl === true,
    });
  });

  ipcMain.handle(IPC.omniboxQuery, (event, raw: unknown) => {
    if (event.sender !== chromeView?.webContents) {
      return { ok: false, error: 'untrusted', suggestions: [], inline: null };
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input', suggestions: [], inline: null };
    }
    const record = raw as Record<string, unknown>;
    const rect = readOmniboxRect(record.rect);
    if (typeof record.query !== 'string' || !rect) {
      return { ok: false, error: 'invalid-input', suggestions: [], inline: null };
    }
    const results = refreshOmnibox(record.query, rect);
    return { ok: true, ...results };
  });

  ipcMain.handle(IPC.omniboxSnapshot, (event) => {
    if (!isOmniboxSender(event)) {
      return {
        ok: false,
        error: 'untrusted',
        suggestions: [],
        inline: null,
        selectedIndex: -1,
        visible: false,
      };
    }
    const children = win?.contentView.children ?? [];
    return {
      ok: true,
      suggestions: omniboxSuggestions,
      inline: omniboxInline,
      query: lastOmniboxQuery,
      selectedIndex: omniboxSelectedIndex,
      visible: omniboxViewAttached,
      bounds: omniboxView?.getBounds(),
      topmost: Boolean(omniboxView && children[children.length - 1] === omniboxView),
    };
  });

  ipcMain.handle(IPC.omniboxAccept, async (event, raw: unknown) => {
    if (!isOmniboxSender(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    const index = typeof record.index === 'number' ? Math.trunc(record.index) : -1;
    const suggestion = id
      ? omniboxSuggestions.find((entry) => entry.id === id)
      : omniboxSuggestions[index];
    if (!suggestion) return { ok: false, error: 'suggestion-not-found' };
    return acceptOmniboxSuggestion(suggestion, record.newTab === true);
  });

  ipcMain.handle(IPC.omniboxHighlight, (event, raw: unknown) => {
    if (event.sender !== chromeView?.webContents) return { ok: false, error: 'untrusted' };
    const index =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).index
        : null;
    if (typeof index !== 'number' || !Number.isInteger(index)) {
      return { ok: false, error: 'invalid-input' };
    }
    if (index < 0 || index >= omniboxSuggestions.length) {
      return { ok: false, error: 'invalid-index' };
    }
    omniboxSelectedIndex = index;
    omniboxView?.webContents.send(EVENTS.omniboxHighlight, index);
    if (nativeOmnibox && omniboxStripId !== null) {
      try {
        nativeOmnibox.omniboxSetSelected(omniboxStripId, index);
      } catch {
        // Strip may be gone; selection is cosmetic.
      }
    }
    return { ok: true };
  });

  ipcMain.handle(IPC.omniboxSession, (event, raw: unknown) => {
    if (event.sender !== chromeView?.webContents) return { ok: false, error: 'untrusted' };
    const active =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).active
        : null;
    if (typeof active !== 'boolean') return { ok: false, error: 'invalid-input' };
    setOmniboxSession(active);
    return { ok: true };
  });

  ipcMain.handle(IPC.omniboxClose, (event) => {
    if (!isOmniboxSender(event)) return { ok: false, error: 'untrusted' };
    endOmniboxSession();
    return { ok: true };
  });

  ipcMain.handle(IPC.omniboxContextMenu, (event, raw: unknown) => {
    if (!win || !chromeView || event.sender !== chromeView.webContents) {
      return { ok: false, error: 'untrusted' };
    }
    const record =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : null;
    const x =
      typeof record?.x === 'number' && Number.isFinite(record.x) ? Math.round(record.x) : null;
    const y =
      typeof record?.y === 'number' && Number.isFinite(record.y) ? Math.round(record.y) : null;
    if (x === null || y === null) return { ok: false, error: 'invalid-input' };

    const contents = chromeView.webContents;
    const pasteAndGoText = normalizePasteAndGo(clipboard.readText());
    const template: MenuItemConstructorOptions[] = [
      { label: nt('native.context.undo'), click: () => contents.undo() },
      { label: nt('native.context.redo'), click: () => contents.redo() },
      { type: 'separator' },
      { label: nt('native.context.cut'), click: () => contents.cut() },
      { label: nt('native.context.copy'), click: () => contents.copy() },
      { label: nt('native.context.paste'), click: () => contents.paste() },
      {
        label: nt('native.context.pasteAndGo'),
        enabled: pasteAndGoText !== null,
        click: () => {
          if (!pasteAndGoText) return;
          contents.send(EVENTS.omniboxPasteAndGo, pasteAndGoText);
        },
      },
      { type: 'separator' },
      { label: nt('native.context.selectAll'), click: () => contents.selectAll() },
    ];
    Menu.buildFromTemplate(template).popup({ window: win, x, y });
    return { ok: true };
  });

  ipcMain.handle(IPC.omniboxRemoveHistory, (event, raw: unknown) => {
    if (event.sender !== chromeView?.webContents) return { ok: false, error: 'untrusted' };
    const url =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).url
        : null;
    if (typeof url !== 'string') return { ok: false, error: 'invalid-input' };
    historyStore?.remove(url);
    const results = refreshOmnibox(lastOmniboxQuery, omniboxRect ?? undefined);
    return { ok: true, ...results };
  });

  ipcMain.handle(IPC.omniboxClearHistory, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    historyStore?.clear();
    const results = refreshOmnibox(lastOmniboxQuery, omniboxRect ?? undefined);
    return { ok: true, ...results };
  });

  ipcMain.handle(IPC.omniboxSetSearchEngine, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const engine =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).engine
        : null;
    if (!isSearchEngineId(engine)) return { ok: false, error: 'invalid-engine' };
    appPreferences = { ...appPreferences, searchEngine: engine };
    persistAppPreferences();
    refreshOmnibox(lastOmniboxQuery, omniboxRect ?? undefined);
    return { ok: true, preferences: appPreferences };
  });

  ipcMain.handle(IPC.back, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    back();
    return { ok: true };
  });

  ipcMain.handle(IPC.forward, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    forward();
    return { ok: true };
  });

  ipcMain.handle(IPC.reload, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    reload();
    return { ok: true };
  });

  ipcMain.handle(IPC.stop, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    stop();
    return { ok: true };
  });

  ipcMain.handle(IPC.getState, (event) => {
    if (!isTrusted(event)) return { ...state, error: 'untrusted' };
    return state;
  });

  ipcMain.handle(IPC.openDevTools, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    toggleDevTools();
    return { ok: true };
  });

  ipcMain.handle(IPC.captureStart, async (event, rawTabId: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!activeTabIsPage() || !captureManager) {
      return { ok: false, error: 'no-active-page' };
    }
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return { ok: false, error: 'no-active-page' };
    const target = captureTargetForTab(tabId);
    if (!target) return { ok: false, error: 'no-active-page' };
    try {
      await captureManager.start(tabId, target, 'page');
      publishTabs();
      return { ok: true, state: captureManager.getSnapshot(tabId) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.captureStop, async (event, rawTabId: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return { ok: false, error: 'no-active-page' };
    await captureManager?.stop(tabId);
    publishTabs();
    return { ok: true, state: captureManager?.getSnapshot(tabId) ?? null };
  });

  ipcMain.handle(IPC.captureGetState, (event, rawTabId: unknown) => {
    if (!isTrusted(event)) return null;
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return null;
    return captureManager?.getSnapshot(tabId) ?? null;
  });

  ipcMain.handle(IPC.captureHoverPreview, (event, raw: unknown) => {
    if (event.sender !== captureView?.webContents) return { ok: false, error: 'untrusted' };
    const input = sanitizeHoverPreviewInput(raw);
    if (!input) return { ok: false, error: 'invalid-input' };
    showHoverPreview(input);
    return { ok: true };
  });

  ipcMain.handle(IPC.captureHoverPreviewHide, (event) => {
    if (event.sender !== captureView?.webContents) return { ok: false, error: 'untrusted' };
    hideHoverPreview();
    return { ok: true };
  });

  ipcMain.handle(IPC.backendGetState, (event) => {
    if (!isTrusted(event)) return null;
    return backendManager?.getState() ?? null;
  });

  ipcMain.handle(IPC.backendGetInfo, (event) => {
    if (!isTrusted(event)) return null;
    return backendManager?.getInfo() ?? null;
  });

  ipcMain.handle(IPC.backendRequest, async (event, method: unknown, params: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (typeof method !== 'string' || method.length === 0) {
      return { ok: false, error: 'invalid-method' };
    }
    const requestParams =
      params && typeof params === 'object' && !Array.isArray(params)
        ? (params as Record<string, unknown>)
        : {};
    const result = await backendManager?.client.request(method, requestParams);
    if (method === 'updateConfig' && result) void syncCaptureConfigFromApp();
    return result ? { ok: true, result } : { ok: false, error: 'backend-unavailable' };
  });

  ipcMain.handle(IPC.backendRestart, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    await backendManager?.restart();
    return { ok: true, state: backendManager?.getState() ?? null };
  });

  ipcMain.handle(IPC.diagnosticsGetReport, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    return { ok: true, report: buildDiagnosticsReport() };
  });

  ipcMain.handle(IPC.diagnosticsOpenLogs, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const dir = crashLogDir();
    if (!dir) return { ok: false, error: 'logs-unavailable' };
    const failure = await shell.openPath(dir);
    return failure ? { ok: false, error: failure } : { ok: true };
  });

  ipcMain.handle(IPC.windowGetChrome, (event) => {
    if (!isTrusted(event)) return { fullscreen: false, customTitlebar: false };
    return windowChromeState();
  });

  ipcMain.handle(IPC.windowGetGlass, (event) => {
    if (!isTrusted(event) && !isChatTrusted(event)) {
      return {
        active: false,
        backend: 'opaque',
        materialStyle: 'none',
        reason: 'untrusted',
        fullscreen: false,
      };
    }
    return glassState();
  });

  ipcMain.handle(IPC.chromePopover, (event, raw: unknown) => {
    if (!chromeView || event.sender !== chromeView.webContents) {
      return { ok: false, error: 'untrusted' };
    }
    if (typeof raw !== 'boolean') return { ok: false, error: 'invalid-value' };
    chromePopoverOpen = raw;
    if (raw) {
      bringChromeToFront();
    } else if (pendingConfirmations.size === 0) {
      attachActiveContent(false);
    }
    updatePermissionBubble();
    return { ok: true };
  });

  ipcMain.handle(IPC.toolsMenuState, (event, raw: unknown) => {
    if (!chromeView || event.sender !== chromeView.webContents) {
      return { ok: false, error: 'untrusted' };
    }
    const input = normalizeToolsMenuStateInput(raw);
    if (!input) return { ok: false, error: 'invalid-value' };
    if (!input.open) {
      closeToolsMenuOverlay(false);
      return { ok: true };
    }
    if (!liveWindow()) return { ok: false, error: 'window-unavailable' };
    if (!showToolsMenuOverlay(input.snapshot)) {
      return { ok: false, error: 'panel-unavailable' };
    }
    return { ok: true };
  });

  ipcMain.handle(IPC.toolsMenuAction, (event, raw: unknown) => {
    if (!toolsMenuView || event.sender !== toolsMenuView.webContents) {
      return { ok: false, error: 'untrusted' };
    }
    const action = normalizeToolsMenuAction(raw);
    if (!action || !toolsMenuOpen) return { ok: false, error: 'invalid-value' };
    if (chromeView && !chromeView.webContents.isDestroyed()) {
      chromeView.webContents.send(EVENTS.toolsMenuActionEvent, action);
    }
    closeToolsMenuOverlay(action.type === 'select');
    return { ok: true };
  });

  ipcMain.handle(IPC.windowToggleZoom, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!win) return { ok: false, error: 'window-unavailable' };
    if (win.isFullScreen()) return { ok: false, error: 'fullscreen' };
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return { ok: true };
  });

  ipcMain.handle(IPC.download, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };

    const request = raw as { url?: unknown; filename?: unknown };
    if (typeof request?.url !== 'string') {
      return { ok: false, error: 'invalid-url' };
    }

    const requestedName =
      typeof request.filename === 'string' && request.filename ? request.filename : '';
    if (request.url.startsWith('media://')) {
      const workspace = backendManager?.getInfo().workspacePath;
      if (!workspace) return { ok: false, error: 'backend-unavailable' };
      const media = resolveMediaPath(workspace, request.url);
      if (!media) return { ok: false, error: 'file-not-found' };
      const options = { defaultPath: requestedName || media.downloadName };
      const result = await dialog.showSaveDialog(options);
      if (result.canceled || !result.filePath) return { ok: false, error: 'canceled' };
      await fs.promises.copyFile(media.filePath, result.filePath);
      return { ok: true, path: result.filePath };
    }

    if (!/^https?:/i.test(request.url)) {
      return { ok: false, error: 'invalid-url' };
    }

    const filename = requestedName || 'download';
    const options = { defaultPath: filename };
    const result = await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) return { ok: false, error: 'canceled' };

    const response = await net.fetch(request.url);
    if (!response.ok) {
      return { ok: false, error: `download failed (${response.status})` };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    await fs.promises.writeFile(result.filePath, buffer);
    return { ok: true, path: result.filePath };
  });

  ipcMain.handle(IPC.tabsGetState, (event) => {
    if (!isTrusted(event)) return { tabs: [], activeTabId: null };
    return tabState();
  });

  ipcMain.handle(IPC.tabCreate, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const record =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const rawUrl = record.url;
    if (rawUrl !== undefined && rawUrl !== null && typeof rawUrl !== 'string') {
      return { ok: false, error: 'invalid-url' };
    }
    if (typeof rawUrl === 'string' && isTroveUrl(rawUrl)) {
      return createInternalTab(rawUrl, activeTab()?.id ?? null);
    }
    if (typeof rawUrl === 'string' && rawUrl.trim()) {
      return createPageTab(rawUrl, 'user', activeTab()?.id ?? null);
    }
    return createInternalTab(START_ROUTE_URL, activeTab()?.id ?? null);
  });

  ipcMain.handle(IPC.tabClose, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const tabId = (raw as Record<string, unknown>).tabId;
    if (typeof tabId !== 'string' || !tabId.trim()) {
      return { ok: false, error: 'invalid-tab-id' };
    }
    return closeTab(tabId.trim());
  });

  ipcMain.handle(IPC.tabActivate, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const tabId = (raw as Record<string, unknown>).tabId;
    if (typeof tabId !== 'string' || !tabId.trim()) {
      return { ok: false, error: 'invalid-tab-id' };
    }
    // Keyboard traversal inside the strip activates without stealing focus from
    // the tab it is about to move to next.
    const focus = (raw as Record<string, unknown>).focus !== false;
    if (!activateTab(tabId.trim(), focus)) {
      return { ok: false, error: 'tab-not-found' };
    }
    return { ok: true, state: tabState(), info: getSessionInfo() };
  });

  const tabIdentityIpc = createTabIdentityIpcHandlers({
    isTrusted,
    resolveFavicon: (url) => faviconCache.resolve(url),
    setMuted: setTabMuted,
    showContextMenu: showTabContextMenu,
  });

  ipcMain.handle(IPC.tabFavicon, tabIdentityIpc.favicon);

  ipcMain.handle(IPC.tabSetMuted, tabIdentityIpc.setMuted);

  ipcMain.handle(IPC.tabContextMenu, tabIdentityIpc.contextMenu);

  ipcMain.handle(IPC.permissionRespond, (event, raw: unknown) => {
    if (!isTrusted(event) && !isPermissionBubbleSender(event)) {
      return { ok: false, error: 'untrusted' };
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    if (!id || typeof record.allowed !== 'boolean') {
      return { ok: false, error: 'invalid-input' };
    }
    for (const queue of permissionQueues.values()) {
      if (queue.respond(id, record.allowed)) return { ok: true };
    }
    return { ok: false, error: 'permission-not-found' };
  });

  ipcMain.handle(IPC.permissionBubbleOpen, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    openPermissionBubble();
    return { ok: true };
  });

  ipcMain.handle(IPC.permissionBubbleDismiss, (event) => {
    if (!isTrusted(event) && !isPermissionBubbleSender(event)) {
      return { ok: false, error: 'untrusted' };
    }
    dismissPermissionBubble();
    return { ok: true };
  });

  ipcMain.handle(IPC.permissionBubbleAnchor, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const rect = readOmniboxRect(raw);
    if (!rect) return { ok: false, error: 'invalid-input' };
    permissionBubbleAnchor = rect;
    updatePermissionBubble();
    return { ok: true };
  });

  ipcMain.handle(IPC.permissionBubbleHeight, (event, raw: unknown) => {
    if (!isPermissionBubbleSender(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const value = (raw as Record<string, unknown>).height;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { ok: false, error: 'invalid-input' };
    }
    permissionBubbleHeight = Math.max(0, Math.min(1200, Math.round(value)));
    if (permissionBubbleAttached) positionPermissionBubble();
    return { ok: true };
  });

  ipcMain.handle(IPC.permissionBubbleFocus, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const focused = (raw as Record<string, unknown>).focused;
    if (typeof focused !== 'boolean') return { ok: false, error: 'invalid-input' };
    permissionAddressFocused = focused;
    updatePermissionBubble();
    return { ok: true };
  });

  ipcMain.handle(IPC.permissionDecisionsList, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    return { ok: true, decisions: sharedPermissionStore?.list() ?? [] };
  });

  ipcMain.handle(IPC.permissionDecisionsRevoke, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    if (!isStorableOrigin(record.origin) || !isKnownPermission(record.permission)) {
      return { ok: false, error: 'invalid-input' };
    }
    if (!sharedPermissionStore?.remove(record.origin, record.permission)) {
      return { ok: false, error: 'not-found' };
    }
    return { ok: true, decisions: sharedPermissionStore.list() };
  });

  ipcMain.handle(IPC.permissionDecisionsClear, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    sharedPermissionStore?.clear();
    return { ok: true, decisions: sharedPermissionStore?.list() ?? [] };
  });

  ipcMain.handle(IPC.confirmRespond, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    if (!id || typeof record.allowed !== 'boolean') {
      return { ok: false, error: 'invalid-input' };
    }
    return resolveConfirmation(id, record.allowed)
      ? { ok: true }
      : { ok: false, error: 'confirmation-not-found' };
  });

  const findQuery = (raw: unknown): string | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const query = (raw as Record<string, unknown>).query;
    if (typeof query !== 'string') return null;
    return query.slice(0, 500);
  };

  ipcMain.handle(IPC.findStart, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const query = findQuery(raw);
    if (query === null) return { ok: false, error: 'invalid-query' };
    const tab = activeTab();
    if (!tab) return { ok: false, error: 'no-active-view' };
    if (!query) {
      tab.view.webContents.stopFindInPage('clearSelection');
      return { ok: true };
    }
    tab.view.webContents.findInPage(query, { forward: true, findNext: false });
    return { ok: true };
  });

  ipcMain.handle(IPC.findNext, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const query = findQuery(raw);
    if (!query) return { ok: false, error: 'invalid-query' };
    const tab = activeTab();
    if (!tab) return { ok: false, error: 'no-active-view' };
    tab.view.webContents.findInPage(query, { forward: true, findNext: true });
    return { ok: true };
  });

  ipcMain.handle(IPC.findPrevious, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const query = findQuery(raw);
    if (!query) return { ok: false, error: 'invalid-query' };
    const tab = activeTab();
    if (!tab) return { ok: false, error: 'no-active-view' };
    tab.view.webContents.findInPage(query, { forward: false, findNext: true });
    return { ok: true };
  });

  ipcMain.handle(IPC.findStop, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    activeContent()?.webContents.stopFindInPage('clearSelection');
    return { ok: true };
  });

  ipcMain.handle(IPC.zoomGet, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const contents = activeContent()?.webContents;
    if (!contents) return { ok: false, error: 'no-active-view' };
    return { ok: true, zoom: zoomStateOf(contents) };
  });

  ipcMain.handle(IPC.zoomSet, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const delta = (raw as Record<string, unknown>).delta;
    if (typeof delta !== 'number' || !Number.isFinite(delta) || Math.abs(delta) > 10) {
      return { ok: false, error: 'invalid-delta' };
    }
    const zoom = applyZoom(delta);
    return zoom ? { ok: true, zoom } : { ok: false, error: 'no-active-view' };
  });

  ipcMain.handle(IPC.zoomReset, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const zoom = applyZoom(null);
    return zoom ? { ok: true, zoom } : { ok: false, error: 'no-active-view' };
  });

  ipcMain.handle(IPC.viewSwitch, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (raw === 'agent') return { ok: false, error: 'agent-view-removed' };
    if (raw !== 'page') return { ok: false, error: 'invalid-view' };
    attachContent();
    return { ok: true, info: getSessionInfo() };
  });

  ipcMain.handle(IPC.sessionGetInfo, (event) => {
    if (!isTrusted(event)) return null;
    return getSessionInfo();
  });

  ipcMain.handle(IPC.sessionSetProfile, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!isAgentProfile(raw)) return { ok: false, error: 'invalid-profile' };
    if (agentRunManager?.getBlockingRun()) return { ok: false, error: 'run-active' };
    await setAgentProfile(raw);
    return { ok: true, info: getSessionInfo() };
  });

  ipcMain.handle(IPC.clearSiteData, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    try {
      const shared = session.fromPartition(SHARED_PARTITION);
      await shared.clearStorageData();
      await shared.clearCache();
      sharedPermissionStore?.clear();
      for (const tab of pageTabs()) tab.view.webContents.reload();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.appSetPanelState, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    if (record.panel !== 'chat' && record.panel !== 'capture') {
      return { ok: false, error: 'invalid-panel' };
    }
    if (typeof record.open !== 'boolean') return { ok: false, error: 'invalid-value' };
    try {
      return {
        ok: true,
        panels: setPanelOpen(record.panel, record.open),
        preferences: appPreferences,
      };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.appGetPreferences, (event) => {
    if (!isTrusted(event)) {
      return {
        launchAtLogin: false,
        chatOpen: true,
        activeChatThread: null,
        chatSelection: null,
        chatPermissionMode: 'auto',
        captureOpen: false,
        capturePanelWidth: 320,
        searchEngine: DEFAULT_SEARCH_ENGINE,
        themeMode: 'system',
        language: null,
        keychainAutofill: false,
        disabledTools: [],
        disabledSkills: [],
        automationSeedVersion: 0,
        sitePermissions: [],
      } satisfies AppPreferences;
    }
    return appPreferences;
  });

  ipcMain.handle(IPC.appGetPanelState, (event) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    return { ok: true, panels: panelState };
  });

  ipcMain.handle(IPC.capturePanelWidth, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    if (typeof record.width !== 'number' || !Number.isFinite(record.width)) {
      return { ok: false, error: 'invalid-width' };
    }
    try {
      return { ok: true, width: setCapturePanelWidth(record.width, record.commit === true) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.appSetLaunchAtLogin, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const enabled = (raw as Record<string, unknown>).enabled;
    if (typeof enabled !== 'boolean') return { ok: false, error: 'invalid-value' };
    try {
      return { ok: true, preferences: setLaunchAtLogin(enabled) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.appSetLanguage, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const value = (raw as Record<string, unknown>).language;
    const language = value === 'en' || value === 'zh-CN' ? value : null;
    try {
      appPreferences = { ...appPreferences, language };
      setNativeLocale(language);
      persistAppPreferences();
      installMenu();
      updateTrayMenu();
      return { ok: true, preferences: appPreferences };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.appSetKeychainAutofill, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const enabled = (raw as Record<string, unknown>).enabled;
    if (typeof enabled !== 'boolean') return { ok: false, error: 'invalid-value' };
    if (enabled && !keychainAutofillAvailable()) {
      return { ok: false, error: 'unavailable' };
    }
    appPreferences = { ...appPreferences, keychainAutofill: enabled };
    persistAppPreferences();
    broadcastKeychainAutofill();
    return { ok: true, preferences: appPreferences };
  });

  ipcMain.handle(IPC.keychainAutofillState, (event) => {
    const tab = pageTabForSender(event.sender);
    return {
      enabled: keychainEnabledFor(tab),
      labels: keychainLabels(),
    } satisfies KeychainAutofillState;
  });

  ipcMain.handle(IPC.keychainFillList, (event, raw: unknown) => {
    const tab = pageTabForSender(event.sender);
    const gate = resolveKeychainRequest({
      enabled: keychainEnabledFor(tab),
      tabKind: tab?.kind ?? 'internal',
      owner: tab?.owner ?? 'agent',
      frameUrl: event.senderFrame?.url ?? null,
    });
    if (!gate.ok) return { ok: false } satisfies KeychainFillListResult;
    const hint = readStringField(raw, 'pageUsername');
    if (hint) credentialsIndex().add(gate.host, hint);
    const accounts = mergeAccountCandidates(hint || null, credentialsIndex().list(gate.host));
    return { ok: true, accounts } satisfies KeychainFillListResult;
  });

  ipcMain.handle(IPC.keychainFill, async (event, raw: unknown) => {
    const tab = pageTabForSender(event.sender);
    const gate = resolveKeychainRequest({
      enabled: keychainEnabledFor(tab),
      tabKind: tab?.kind ?? 'internal',
      owner: tab?.owner ?? 'agent',
      frameUrl: event.senderFrame?.url ?? null,
    });
    if (!gate.ok) return { ok: false, reason: gate.reason } satisfies KeychainFillResult;
    const account = readStringField(raw, 'account');
    if (!account) return { ok: false, reason: 'invalid' } satisfies KeychainFillResult;
    let reason: KeychainFailureReason = 'not-found';
    for (const server of keychainServersForHost(gate.host)) {
      const result = await readKeychainCredential(server, account);
      if (result.ok) {
        credentialsIndex().add(gate.host, account);
        return {
          ok: true,
          username: account,
          password: result.password,
        } satisfies KeychainFillResult;
      }
      reason = result.reason;
      if (result.reason !== 'not-found') break;
    }
    return { ok: false, reason } satisfies KeychainFillResult;
  });

  ipcMain.handle(IPC.appGetHostLocale, (event) => {
    if (!isTrusted(event)) return null;
    try {
      return app.getLocale();
    } catch {
      return null;
    }
  });

  ipcMain.handle(IPC.appSetTheme, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const mode = normalizeThemeMode((raw as Record<string, unknown>).mode);
    try {
      if (appPreferences.themeMode !== mode) {
        appPreferences = { ...appPreferences, themeMode: mode };
        persistAppPreferences();
      }
      const resolved = applyNativeTheme(mode);
      applyWindowTheme(resolved);
      return { ok: true, resolved };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.agentCheckProvider, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentProviderSettings) {
      return { ok: false, error: 'provider-not-configured' };
    }
    const provider = await checkActiveProvider();
    return provider ? { ok: true, provider } : { ok: false, error: 'provider-unavailable' };
  });

  ipcMain.handle(IPC.agentConfigGet, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    return { ok: true, config: agentConfigSnapshot() } satisfies AgentConfigResult;
  });

  ipcMain.handle(IPC.agentProviderSave, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = agentProviderStore;
    const settings = agentProviderSettings;
    if (!store || !settings) return { ok: false, error: 'provider-store-unavailable' };
    const draft = parseProviderSavePayload(raw);
    if (!draft) return { ok: false, error: 'invalid-provider' };
    try {
      const existing = settings.providers.find((entry) => entry.id === draft.id) ?? null;
      const provider = providerFromDraft(draft, existing);
      const providers = existing
        ? settings.providers.map((entry) => (entry.id === provider.id ? provider : entry))
        : [...settings.providers, provider];
      agentProviderSettings = store.save({
        ...settings,
        providers,
        activeProviderId: settings.activeProviderId || provider.id,
      });
      cacheProviderSecrets(agentProviderSettings);
      workspaceRootCache = null;
      refreshAgentProviderStatus();
      broadcastCopilot();
      ensureDefaultAutomations();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return {
        ok: false,
        error: errorMessage(error),
        config: agentConfigSnapshot(),
      };
    }
  });

  ipcMain.handle(IPC.agentProviderRemove, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = agentProviderStore;
    const settings = agentProviderSettings;
    if (!store || !settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = typeof record?.id === 'string' ? record.id.trim() : '';
    if (!id) return { ok: false, error: 'invalid-provider-id' };
    if (!settings.providers.some((entry) => entry.id === id)) {
      return { ok: false, error: 'provider-not-found' };
    }
    try {
      deleteProviderSecret(id);
    } catch (error) {
      console.warn(`[agent] could not delete credential for ${id}: ${redactText(String(error))}`);
    }
    const providers = settings.providers.filter((entry) => entry.id !== id);
    try {
      agentProviderSettings = store.save({
        ...settings,
        providers,
        activeProviderId: providers.some((entry) => entry.id === settings.activeProviderId)
          ? settings.activeProviderId
          : (providers[0]?.id ?? ''),
      });
      providerSecretCache.delete(id);
      localProviderReachable.delete(id);
      if (appPreferences.chatSelection?.providerId === id) {
        appPreferences = { ...appPreferences, chatSelection: null };
        persistAppPreferences();
      }
      workspaceRootCache = null;
      refreshAgentProviderStatus();
      broadcastCopilot();
      ensureDefaultAutomations();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return { ok: false, error: errorMessage(error), config: agentConfigSnapshot() };
    }
  });

  ipcMain.handle(IPC.agentProviderSetActive, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = agentProviderStore;
    const settings = agentProviderSettings;
    if (!store || !settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = typeof record?.id === 'string' ? record.id.trim() : '';
    if (!settings.providers.some((entry) => entry.id === id)) {
      return { ok: false, error: 'provider-not-found' };
    }
    try {
      agentProviderSettings = store.save({ ...settings, activeProviderId: id });
      refreshAgentProviderStatus();
      broadcastCopilot();
      ensureDefaultAutomations();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return { ok: false, error: errorMessage(error), config: agentConfigSnapshot() };
    }
  });

  ipcMain.handle(IPC.agentProviderTest, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const settings = agentProviderSettings;
    if (!settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = typeof record?.id === 'string' ? record.id.trim() : '';
    const provider = settings.providers.find((entry) => entry.id === id);
    if (!provider) return { ok: false, error: 'provider-not-found' };
    try {
      const result = await testProviderConnection(provider);
      refreshAgentProviderStatus();
      return result;
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(IPC.agentProviderSetSecret, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const settings = agentProviderSettings;
    if (!settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = typeof record?.id === 'string' ? record.id.trim() : '';
    const secret = typeof record?.secret === 'string' ? record.secret : '';
    const provider = settings.providers.find((entry) => entry.id === id);
    if (!provider) return { ok: false, error: 'provider-not-found' };
    try {
      if (secret) {
        writeProviderSecret(id, secret);
        providerSecretCache.set(id, secret);
      } else {
        deleteProviderSecret(id);
        providerSecretCache.delete(id);
      }
      refreshAgentProviderStatus();
      broadcastCopilot();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return { ok: false, error: errorMessage(error), config: agentConfigSnapshot() };
    }
  });

  ipcMain.handle(IPC.agentChatConfigSet, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = agentProviderStore;
    const settings = agentProviderSettings;
    if (!store || !settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    if (!record) return { ok: false, error: 'invalid-input' };
    const personalityRaw = record.personality;
    const workingDirRaw = record.workingDir;
    let personality: ChatPersonality | undefined;
    if (personalityRaw !== undefined) {
      if (personalityRaw === null || typeof personalityRaw !== 'object') {
        return { ok: false, error: 'invalid-personality' };
      }
      const entry = personalityRaw as Record<string, unknown>;
      personality = {
        presetId: (typeof entry.presetId === 'string'
          ? entry.presetId
          : 'assistant') as ChatPersonality['presetId'],
        instructions: typeof entry.instructions === 'string' ? entry.instructions : null,
      };
    }
    let workingDir: string | null | undefined;
    if (workingDirRaw !== undefined) {
      if (workingDirRaw === null || workingDirRaw === '') {
        workingDir = null;
      } else if (typeof workingDirRaw === 'string') {
        const trimmed = workingDirRaw.trim();
        if (!path.isAbsolute(trimmed)) {
          return { ok: false, error: nt('settings.workingDirAbsolute') };
        }
        try {
          if (!fs.statSync(trimmed).isDirectory()) {
            return { ok: false, error: nt('settings.workingDirNotDir') };
          }
        } catch {
          return { ok: false, error: nt('settings.workingDirMissing') };
        }
        workingDir = trimmed;
      } else {
        return { ok: false, error: 'invalid-working-dir' };
      }
    }
    try {
      agentProviderSettings = store.save({
        ...settings,
        ...(personality ? { personality } : {}),
        ...(workingDir !== undefined ? { workingDir } : {}),
      });
      workspaceRootCache = null;
      refreshAgentProviderStatus();
      broadcastCopilot();
      ensureDefaultAutomations();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return { ok: false, error: errorMessage(error), config: agentConfigSnapshot() };
    }
  });

  ipcMain.handle(IPC.agentWorkspacePick, async (event) => {
    if (!isTrusted(event))
      return { ok: false, error: 'untrusted' } satisfies AgentWorkspacePickResult;
    if (!win) return { ok: false, error: 'window-unavailable' } satisfies AgentWorkspacePickResult;
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory'],
    });
    return {
      ok: true,
      path: result.canceled ? null : (result.filePaths[0] ?? null),
    } satisfies AgentWorkspacePickResult;
  });

  ipcMain.handle(IPC.copilotGetState, (event) => {
    if (!isChatTrusted(event)) {
      return {
        ...copilotState(),
        available: false,
      };
    }
    return copilotState();
  });

  ipcMain.handle(IPC.copilotSend, async (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!copilotManager) return { ok: false, error: 'chat-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const content = typeof record.content === 'string' ? record.content.trim() : '';
    if (!content) return { ok: false, error: 'message-required' };
    if (content.length > 20_000) return { ok: false, error: 'message-too-long' };
    try {
      await copilotManager.sendMessage(content, { interrupt: record.interrupt === true });
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotControl, async (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!copilotManager) return { ok: false, error: 'chat-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const action = (raw as Record<string, unknown>).action;
    const actions: CopilotAction[] = ['pause', 'resume', 'stop', 'takeover'];
    if (!actions.includes(action as CopilotAction)) {
      return { ok: false, error: 'invalid-action' };
    }
    try {
      if (action === 'pause') await copilotManager.pause();
      else if (action === 'resume') await copilotManager.resume();
      else if (action === 'stop') await copilotManager.stop();
      else await copilotManager.takeover();
      if (action === 'stop' || action === 'takeover') {
        approvalBroker?.dropAll(nt('copilot.droppedRunning'));
      }
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotResolveApproval, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!approvalBroker) return { ok: false, error: 'chat-unavailable' };
    const parsed = parseApprovalResolution(raw);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const resolved = approvalBroker.resolve(parsed.id, parsed.decision);
    broadcastCopilot();
    return resolved
      ? { ok: true, state: copilotState() }
      : { ok: false, error: 'approval-not-found', state: copilotState() };
  });

  const automationIpc = createAutomationIpcHandlers({
    getStore: () => automationTaskStore,
    getService: () => automationService,
    isTrusted,
    broadcast: broadcastAutomations,
    ensureSeeded: ensureDefaultAutomations,
  });

  ipcMain.handle(IPC.automationsList, automationIpc.list);
  ipcMain.handle(IPC.automationsCreate, automationIpc.create);
  ipcMain.handle(IPC.automationsUpdate, automationIpc.update);
  ipcMain.handle(IPC.automationsDelete, automationIpc.delete);
  ipcMain.handle(IPC.automationsRun, automationIpc.run);

  const toolCatalogIpc = createToolCatalogIpcHandlers({
    getDisabled: () => appPreferences.disabledTools,
    setDisabled: (disabled) => applyDisabledTools(disabled),
    isTrusted,
    broadcast: (snapshot) => broadcastTools(snapshot),
  });
  ipcMain.handle(IPC.toolsList, toolCatalogIpc.list);
  ipcMain.handle(IPC.toolsUpdate, toolCatalogIpc.update);

  const skillsIpc = createSkillsIpcHandlers({
    getRoot: () => resolveChatWorkspaceRoot(),
    getDisabled: () => appPreferences.disabledSkills,
    setDisabled: (names) => applyDisabledSkills(names),
    isTrusted,
    broadcast: (catalog) => broadcastSkills(catalog),
    pickSources: async (kind) => {
      if (!win) return [];
      const result = await dialog.showOpenDialog(
        win,
        kind === 'files'
          ? {
              properties: ['openFile', 'multiSelections'],
              filters: [{ name: 'Markdown', extensions: ['md'] }],
            }
          : { properties: ['openDirectory'] }
      );
      return result.canceled ? [] : result.filePaths;
    },
  });
  ipcMain.handle(IPC.skillsList, skillsIpc.list);
  ipcMain.handle(IPC.skillsUpdate, skillsIpc.update);
  ipcMain.handle(IPC.skillsImport, skillsIpc.import);
  ipcMain.handle(IPC.skillsRemove, skillsIpc.remove);

  ipcMain.handle(IPC.copilotThreads, (event) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    return { ok: true, threads: chatStore.listThreads() };
  });

  ipcMain.handle(IPC.copilotCreateThread, (event) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    try {
      chatStore.createThread();
      rememberChatThread();
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotSwitchThread, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    const id = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).id : null;
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid-thread' };
    try {
      chatStore.switchThread(id);
      rememberChatThread();
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch {
      return { ok: false, error: 'thread-not-found', state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotRenameThread, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = record?.id;
    const title = record?.title;
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid-thread' };
    if (typeof title !== 'string') return { ok: false, error: 'invalid-title' };
    try {
      chatStore.renameThread(id, title);
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotPinThread, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = record?.id;
    const pinned = record?.pinned;
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid-thread' };
    if (typeof pinned !== 'boolean') return { ok: false, error: 'invalid-pinned' };
    try {
      chatStore.pinThread(id, pinned);
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotListModels, (event) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    const models: CopilotModelOption[] = [];
    for (const provider of agentProviderSettings?.providers ?? []) {
      for (const model of provider.models) {
        models.push({
          providerId: provider.id,
          providerName: provider.name,
          modelId: model.id,
          label: `${provider.name} · ${model.name ?? model.id}`,
          vision: appearsVisionModel(model.id, model.name),
        });
      }
    }
    return { ok: true, models, selection: effectiveChatSelection() };
  });

  ipcMain.handle(IPC.copilotSetModel, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentHost) {
      return { ok: false, error: 'chat-unavailable', state: copilotState() };
    }
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const providerId = typeof record?.providerId === 'string' ? record.providerId.trim() : '';
    const modelId = typeof record?.modelId === 'string' ? record.modelId.trim() : '';
    if (!providerId || !modelId || modelId.length > 200) {
      return { ok: false, error: 'invalid-model', state: copilotState() };
    }
    const provider = agentProviderSettings?.providers.find((entry) => entry.id === providerId);
    if (!provider || !provider.models.some((model) => model.id === modelId)) {
      return { ok: false, error: 'invalid-model', state: copilotState() };
    }
    appPreferences = {
      ...appPreferences,
      chatSelection: { providerId, modelId },
    };
    persistAppPreferences();
    refreshAgentProviderStatus();
    broadcastCopilot();
    return { ok: true, state: copilotState() };
  });

  ipcMain.handle(IPC.copilotSetPermissionMode, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const mode = record?.mode;
    if (!isChatPermissionMode(mode)) {
      return { ok: false, error: 'invalid-mode', state: copilotState() };
    }
    appPreferences = { ...appPreferences, chatPermissionMode: mode };
    persistAppPreferences();
    broadcastCopilot();
    return { ok: true, state: copilotState() };
  });

  ipcMain.handle(IPC.agentGetState, (event) => {
    if (!isTrusted(event) || !agentRunManager) {
      return {
        available: false,
        activeRun: null,
        currentRun: null,
        runs: [],
        provider: agentProviderStatus,
      };
    }
    const activeRun = agentRunManager.getActiveRun();
    const runs = agentRunManager.listRuns({ limit: 10 });
    return {
      available: true,
      activeRun,
      currentRun: activeRun ?? runs[0] ?? null,
      runs,
      provider: agentProviderStatus,
    };
  });

  ipcMain.handle(IPC.agentStart, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };

    const parsed = parseAgentStartInput(raw);
    if ('error' in parsed) return { ok: false, error: parsed.error };

    const targetTab = ensureAgentRunTab();
    if (!targetTab) return { ok: false, error: 'no-page-tab' };
    if (parsed.targetUrl) {
      const navigation = await navigateTab(targetTab, parsed.targetUrl);
      if (!navigation.ok) return { ok: false, error: navigation.error ?? 'navigation-failed' };
    }
    agentRunTargetTabId = targetTab.id;

    try {
      const run = await agentRunManager.start({
        goal: parsed.goal,
        targetUrl: parsed.targetUrl,
        profile: agentProfile,
      });
      return { ok: true, run };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  const handleAgentControl = async (
    event: IpcMainInvokeEvent,
    raw: unknown,
    action: (id?: string) => Promise<unknown>
  ) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    const id = typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
    try {
      return { ok: true, run: await action(id) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  };

  ipcMain.handle(IPC.agentPause, (event, raw: unknown) =>
    handleAgentControl(event, raw, (id) => agentRunManager!.pause(id))
  );

  ipcMain.handle(IPC.agentResume, (event, raw: unknown) =>
    handleAgentControl(event, raw, (id) => agentRunManager!.resume(id))
  );

  ipcMain.handle(IPC.agentStop, (event, raw: unknown) =>
    handleAgentControl(event, raw, (id) => agentRunManager!.stop(id))
  );

  ipcMain.handle(IPC.agentTakeover, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    const id = typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
    try {
      const run = await agentRunManager.requestTakeover(id);
      const target = agentRunTargetTabId ? tabById(agentRunTargetTabId) : activePageTab();
      if (target) activateTab(target.id, true);
      target?.view.webContents.focus();
      return { ok: true, run };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.agentGetEvents, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const runId = typeof record.runId === 'string' ? record.runId.trim() : '';
    if (!runId) return { ok: false, error: 'run-id-required' };
    const limit = typeof record.limit === 'number' ? record.limit : 100;
    try {
      return { ok: true, events: agentRunManager.listEvents(runId, { limit }) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.agentListRuns, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    const record =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const limit = typeof record.limit === 'number' ? record.limit : 50;
    try {
      return {
        ok: true,
        runs: agentRunManager.listRuns({ limit }),
        activeRunId: agentRunManager.getActiveRun()?.id ?? null,
      };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.agentGetRunDetail, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const runId = typeof record.runId === 'string' ? record.runId.trim() : '';
    if (!runId) return { ok: false, error: 'run-id-required' };
    try {
      const run = agentRunManager.getRun(runId);
      if (!run) return { ok: false, error: 'run-not-found' };
      return {
        ok: true,
        detail: {
          run,
          steps: agentRunManager.listSteps(runId, { limit: 200 }),
          events: agentRunManager.listEvents(runId, { limit: 200 }),
        },
      };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });
}

const WINDOW_REVEAL_TIMEOUT_MS = 1500;

/**
 * `BaseWindow` has no `ready-to-show`; approximate the chrome view's first
 * committed frame and fall back to a timeout so a stalled load cannot hide the
 * window forever.
 */
function waitForFirstPaint(contents: WebContents): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, WINDOW_REVEAL_TIMEOUT_MS);
    contents.once('destroyed', finish);
    contents.once('did-finish-load', () => {
      void contents
        .executeJavaScript(
          'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))'
        )
        .catch(() => undefined)
        .then(finish);
    });
  });
}

async function createWindow(): Promise<void> {
  const primaryDisplay = screen.getPrimaryDisplay();
  const workAreas = [
    primaryDisplay.workArea,
    ...screen
      .getAllDisplays()
      .filter((display) => display.id !== primaryDisplay.id)
      .map((display) => display.workArea),
  ];
  const initialBounds = resolveWindowBounds(rememberedWindowState, workAreas);
  lastNormalBounds = initialBounds;
  const restoreFullscreen = rememberedWindowState?.fullscreen === true;

  const glassBackend = bootGlassBackend();
  const glassActive = glassBackend !== 'opaque';
  console.log(
    `[glass] backend=${glassBackend} style=${glassBackend === 'liquid' ? resolveGlassStyle() : glassBackend === 'vibrancy' ? 'classic' : 'none'} liquid=${glassSupport.liquid} reduceTransparency=${glassSupport.reduceTransparency}`
  );

  win = new BaseWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    width: initialBounds.width,
    height: initialBounds.height,
    title: APP_DISPLAY_NAME,
    show: false,
    transparent: glassActive,
    backgroundColor: glassActive ? '#00000000' : THEME_WINDOW_BACKGROUNDS[bootThemeResolved],
    ...(glassActive && glassBackend === 'vibrancy'
      ? { vibrancy: 'under-window' as const, visualEffectState: 'followWindow' as const }
      : {}),
    ...(restoreFullscreen ? { fullscreen: true } : {}),
    ...(CUSTOM_TITLEBAR
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: 16 },
        }
      : {}),
  });
  if (rememberedWindowState?.maximized && !restoreFullscreen) win.maximize();

  nativeOmnibox = loadNativeOmnibox();
  if (nativeOmnibox && win) {
    try {
      omniboxStripId = nativeOmnibox.omniboxCreate(win.getNativeWindowHandle(), (index) => {
        acceptOmniboxIndex(index);
      });
    } catch (error) {
      console.warn(
        '[omnibox] native strip failed:',
        error instanceof Error ? error.message : String(error)
      );
      nativeOmnibox = null;
      omniboxStripId = null;
    }
  }

  backdropView = new View();
  backdropView.setBackgroundColor(
    glassActive ? '#00000000' : THEME_WINDOW_BACKGROUNDS[bootThemeResolved]
  );
  win.contentView.addChildView(backdropView);

  chromeView = new WebContentsView({
    webPreferences: {
      partition: 'persist:ui',
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
    },
  });
  win.contentView.addChildView(chromeView);
  chromeView.setBackgroundColor('#00000000');
  chromeView.webContents.on('did-finish-load', () => {
    broadcastWindowChrome();
    broadcastGlass();
    // A reloaded chrome renderer missed every queue event. Replay the current
    // pending requests so the badge (and reopening the bubble) keep working.
    publishPermissionQueue();
  });
  chromeView.webContents.on('did-start-loading', () => {
    closeToolsMenuOverlay(false);
    if (!chromePopoverOpen) return;
    chromePopoverOpen = false;
    if (pendingConfirmations.size === 0) {
      attachActiveContent(false);
    }
    updatePermissionBubble();
  });
  wireRendererGone(chromeView.webContents, {
    process: 'renderer',
    subject: 'chrome view',
    reload: () => chromeView?.webContents.reload(),
  });
  wireContentsUnresponsive(chromeView.webContents, 'chrome view');
  hardenWebSession(SHARED_PARTITION, permissionQueueFor(SHARED_PARTITION));

  const restored = loadBrowserSession();
  const restoredEntries = (restored?.entries ?? []).filter(
    (entry) => !(entry.kind === 'page' && uiDevServerUrl() !== null && isUiDevUrl(entry.url))
  );
  const restoredTabs: TabRuntime[] = [];
  for (const entry of restoredEntries) {
    if (entry.kind === 'internal') {
      const tab = createInternalTabRuntime(internalRouteForUrl(entry.url)?.id ?? null, null);
      restoredTabs.push(tab);
      void tab.view.webContents.loadURL(entry.url).catch(() => undefined);
    } else {
      const tab = createTabRuntime(SHARED_PARTITION, true);
      restoredTabs.push(tab);
      void tab.view.webContents.loadURL(entry.url).catch(() => undefined);
    }
  }
  const firstPage = restoredTabs[0] ?? createInternalTabRuntime('start');
  if (restoredTabs.length === 0) {
    void firstPage.view.webContents.loadURL(START_ROUTE_URL).catch(() => undefined);
  }
  lastPageTabId = firstPage.id;

  agentProfile = 'shared';
  agentPartition = SHARED_PARTITION;

  const restoredActivePage =
    restoredTabs[Math.min(restoredTabs.length - 1, restored?.activeIndex ?? 0)] ?? firstPage;
  lastPageTabId = restoredActivePage.id;

  hardenChromeView(chromeView);

  chatSidecar = new ChatWindowHost({
    getMainWindow: () => win,
    loadContent: (contents) => loadUiPage(contents, CHAT_PAGE),
    backgroundColor:
      glassActive && glassBackend === 'vibrancy'
        ? '#00000000'
        : THEME_WINDOW_BACKGROUNDS[bootThemeResolved],
    glassBackend,
    glassTint: glassTint(bootThemeResolved),
    onGeometryChange: () => evaluateChatPresentation(),
  });
  mainGlass =
    glassBackend === 'liquid' ? createGlassController(win, glassTint(bootThemeResolved)) : null;

  const userData = app.getPath('userData');
  const sink = backendManager
    ? new VfsCaptureSink(backendManager.client)
    : new FileCaptureSink(path.join(userData, 'captures'));
  captureManager = new CaptureManager({
    sink,
    muxer: new FfmpegMuxer(path.join(userData, 'capture-temp')),
    onState: (snapshot) => {
      const isCapturing = snapshot.status === 'active';
      const wasCapturing = capturingTabs.has(snapshot.tabId);
      if (isCapturing !== wasCapturing) {
        if (isCapturing) capturingTabs.add(snapshot.tabId);
        else capturingTabs.delete(snapshot.tabId);
        publishTabs();
      }
      broadcastToUi(EVENTS.captureState, snapshot);
    },
  });

  registerIpc();
  installMenu();

  attachActiveContent(false);
  prepareOmniboxOverlay();

  win.on('resize', () => {
    layout();
    evaluateChatPresentation();
    if (omniboxViewAttached) resetOmniboxOverlay();
    closeToolsMenuOverlay();
  });
  screen.on('display-metrics-changed', () => {
    layout();
  });
  win.on('resized', trackNormalWindowGeometry);
  win.on('moved', trackNormalWindowGeometry);
  win.on('maximize', () => {
    resetOmniboxOverlay();
    scheduleWindowStateSave();
  });
  win.on('unmaximize', () => {
    resetOmniboxOverlay();
    scheduleWindowStateSave();
  });
  win.on('blur', endOmniboxSession);
  win.on('enter-full-screen', () => {
    resetOmniboxOverlay();
    applyGlassWindowMode();
    broadcastWindowChrome();
    evaluateChatPresentation();
    scheduleWindowStateSave();
  });
  win.on('leave-full-screen', () => {
    resetOmniboxOverlay();
    applyGlassWindowMode();
    broadcastWindowChrome();
    evaluateChatPresentation();
    scheduleWindowStateSave();
  });
  win.on('close', () => {
    mainGlass?.dispose();
    mainGlass = null;
    saveBrowserSessionNow();
    saveWindowStateNow();
  });
  win.on('closed', () => {
    // Teardown must always complete: a step throwing on an already-destroyed
    // object must not skip the cleanup after it (or leak the dead `win`).
    const safe = (step: string, fn: () => void): void =>
      runTeardownStep(step, fn, (name, error) =>
        writeCrashLog({
          level: 'err',
          process: 'main',
          message: `[teardown:${name}] ${String(error)}`,
        })
      );
    safe('capture-stop', () => void captureManager?.stopAll());
    captureManager = null;
    safe('glass-dispose', () => {
      mainGlass?.dispose();
      mainGlass = null;
    });
    safe('permission-queues', () => {
      for (const partition of [...permissionQueues.keys()]) {
        disposePermissionQueue(partition);
      }
      sharedPermissionStore = null;
    });
    safe('confirmations', () => {
      for (const pending of pendingConfirmations.values()) {
        clearTimeout(pending.timer);
        pending.resolve(false);
      }
      pendingConfirmations.clear();
    });
    safe('capture-view', () => {
      if (captureView && !captureView.webContents.isDestroyed()) {
        captureView.webContents.close();
      }
      captureView = null;
      captureViewAttached = false;
    });
    safe('hover-preview', destroyHoverPreview);
    safe('tools-menu', () => {
      closeToolsMenuOverlay(false);
      if (toolsMenuView && !toolsMenuView.webContents.isDestroyed()) {
        toolsMenuView.webContents.close();
      }
      toolsMenuView = null;
      toolsMenuReady = false;
    });
    safe('omnibox', () => {
      if (omniboxView && !omniboxView.webContents.isDestroyed()) {
        omniboxView.webContents.close();
      }
      omniboxView = null;
      omniboxViewAttached = false;
      omniboxRect = null;
      omniboxSuggestions = [];
      omniboxInline = null;
      setOmniboxSession(false);
      if (nativeOmnibox && omniboxStripId !== null) {
        try {
          nativeOmnibox.omniboxDestroy(omniboxStripId);
        } catch {
          // The strip is going away with the window.
        }
      }
      omniboxStripId = null;
      nativeOmnibox = null;
      omniboxNativeShown = false;
    });
    safe('sidecar', () => {
      chatSidecar?.destroy();
      chatSidecar = null;
    });
    safe('tab-runtime', () => {
      // Only release the map: child views are torn down with the destroyed
      // window; closing their webContents here races Chromium teardown.
      tabRuntime.clear();
    });
    win = null;
    chromeView = null;
    backdropView = null;
  });

  const chromeFirstFrame = waitForFirstPaint(chromeView.webContents);
  await loadUiPage(chromeView.webContents, RENDERER_PAGE);

  if (restoredActivePage.id !== firstPage.id) {
    activateTab(restoredActivePage.id, false);
  } else {
    attachActiveContent(false);
  }

  const active = activeTab() ?? firstPage;
  publishActiveTabState(active);
  sessionReady = true;
  publishTabs();
  evaluateChatPresentation({ animate: true, focus: false });

  void chromeFirstFrame.then(() => {
    if (!win || win.isDestroyed()) return;
    win.show();
    win.focus();
  });
}

function openAgentRunStore(): AgentRunStore | null {
  try {
    const store = new AgentRunStore({
      databasePath: path.join(app.getPath('userData'), 'agent-runs.db'),
      Database: loadElectronDatabaseConstructor(),
    });
    const interrupted = store.recoverInterruptedRuns();
    if (interrupted > 0) {
      console.warn(`[agent] marked ${interrupted} interrupted run(s) for review`);
    }
    return store;
  } catch (error) {
    console.error('[agent] run store unavailable:', error);
    return null;
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    win?.focus();
  });

  void app.whenReady().then(async () => {
    appPreferences = loadAppPreferences();
    setNativeLocale(appPreferences.language);
    rememberedWindowState = loadWindowState(windowStatePath());
    bootThemeResolved = applyNativeTheme(appPreferences.themeMode);
    historyStore = openHistoryStore();
    panelState = {
      chatOpen: appPreferences.chatOpen,
      captureOpen: appPreferences.captureOpen,
      chatDock: 'off',
    };
    applyLoginItem();
    agentRunStore = openAgentRunStore();
    if (agentRunStore) {
      agentRunManager = new AgentRunManager({
        store: agentRunStore,
        onEvent: (event) => {
          broadcastToUi(EVENTS.agentEvent, event);
          copilotManager?.handleRunEvent(event);
          automationService?.handleRunEvent(event);
          if (isTerminalRunStatus(event.run.status)) agentRunTargetTabId = null;
          dockIndicator?.update(agentRunManager?.getActiveRun() ?? null);
          updateTrayMenu();
        },
      });
      dockIndicator = new AgentDockIndicator(createDockAdapter());
      dockIndicator.update(agentRunManager.getActiveRun());

      chatStore = new ChatStore(agentRunStore);
      if (appPreferences.activeChatThread) {
        try {
          chatStore.switchThread(appPreferences.activeChatThread);
        } catch {
          console.warn('[copilot] saved chat thread no longer exists; keeping default');
        }
      }

      approvalBroker = new CopilotApprovalBroker({
        getMode: () => appPreferences.chatPermissionMode,
        resolveThreadForRun: (runId) => {
          const turn = chatStore?.turnForRun(runId);
          if (turn) return turn.threadId;
          const run = agentRunManager?.getRun(runId);
          const threadId = run?.metadata?.chatThreadId;
          return typeof threadId === 'string' ? threadId : null;
        },
        onChange: () => broadcastCopilot(),
        onError: (error, context) =>
          console.error(`[copilot] ${context}: ${redactText(String(error))}`),
      });

      copilotManager = new CopilotManager({
        chat: chatStore,
        manager: agentRunManager,
        prepareRun: async () => {
          const chat = chatSelectionStatus();
          if (!chat.available) {
            return { error: chat.reason ?? nt('copilot.unavailable') };
          }
          const tab = activePageTab();
          let targetUrl: string | null = null;
          try {
            targetUrl = tab ? tab.view.webContents.getURL() || null : null;
          } catch {
            targetUrl = null;
          }
          return { profile: agentProfile, targetUrl };
        },
        onUpdate: () => broadcastCopilot(),
        onError: (error, context) =>
          console.error(`[copilot] ${context}: ${redactText(String(error))}`),
      });
      copilotManager.recoverInterrupted();
      broadcastCopilot();

      const getBrowserPage = (tabId?: string | null) => {
        const tab = resolveToolTab(tabId);
        return tab ? createWebContentsBrowserPage(tab.view.webContents) : null;
      };
      const getMediaPage = (tabId?: string | null) => {
        const tab = resolveToolTab(tabId);
        return tab ? createWebContentsMediaPage(tab.view.webContents) : null;
      };
      const saveAgentCandidates = async (candidates: MediaCandidate[], tabId?: string | null) => {
        const tab = resolveToolTab(tabId);
        if (!tab) throw new Error('No matching page tab is available');
        if (!captureManager) throw new Error('Capture service is unavailable');
        return captureManager.saveSelected(
          tab.id,
          createLocalCaptureTarget(tab.view.webContents, 'agent'),
          candidates
        );
      };

      const policyStore = new AgentPolicyStore({
        policyPath: path.join(app.getPath('userData'), 'agent-policy.json'),
      });
      let policy: AgentPolicy;
      try {
        policy = new AgentPolicy(policyStore.ensureDefault());
      } catch (error) {
        console.warn('[agent] policy config invalid; using defaults:', redactText(String(error)));
        policy = new AgentPolicy(DEFAULT_AGENT_POLICY_SETTINGS);
      }

      policy.setToolSurface(
        AGENT_TOOL_SURFACE_NAMES,
        (name) => !appPreferences.disabledTools.includes(name)
      );

      const pageFailures = new PageFailureTracker({ maxFailures: 3 });

      const navigateAgent = async (rawUrl: string): Promise<void> => {
        const tab = activePageTab();
        if (!tab) throw new Error('No page tab is available');
        const checked = policy.assertNavigation(rawUrl);
        await policy.pace(checked.domain);
        await retryWithBackoff(() => tab.view.webContents.loadURL(checked.url), {
          attempts: 2,
          baseDelayMs: 300,
          isRetryable: isTransientNavigationError,
        });
      };

      const browserTools = createBrowserTools({
        getPage: getBrowserPage,
        policy,
        failureTracker: pageFailures,
        navigateAttempts: 2,
        retryBaseDelayMs: 300,
      });
      const mediaTools = createMediaTools({
        getPage: getMediaPage,
        saveCandidates: saveAgentCandidates,
        policy,
        library: () => backendManager?.client ?? null,
        onSaved: (runId, counts) => {
          try {
            agentRunManager?.incrementCounts(runId, {
              savedCount: counts.saved,
              skippedCount: counts.skipped,
              failedCount: counts.failed,
            });
          } catch {
            // Run counters are best-effort; the media is already saved.
          }
        },
        resolveVisionTarget: (runId) => {
          const run = agentRunManager?.getRun(runId);
          const taskId = run?.metadata?.taskId;
          if (typeof taskId !== 'string' || !taskId) {
            throw new Error(nt('automation.error.processMediaOnly'));
          }
          const task = automationTaskStore?.get(taskId);
          if (!task) throw new Error(nt('automation.error.taskMissing'));
          const provider = agentProviderSettings?.providers.find(
            (entry) => entry.id === task.providerId
          );
          if (!provider) throw new Error(nt('automation.error.taskProviderMissing'));
          return resolveTaskVisionTarget(task.modelId, provider);
        },
      });
      const tabTools = createTabTools({
        listTabs: () => pageTabs().map(tabToolInfo),
        openTab: async (rawUrl) => {
          const checked = policy.assertNavigation(rawUrl);
          await policy.pace(checked.domain);
          const tab = createTabRuntime(SHARED_PARTITION, true, 'agent');
          activateTab(tab.id, true);
          const result = await navigateTab(tab, checked.url);
          if (!result.ok) throw new Error(result.error ?? 'navigation-failed');
          return tabToolInfo(tab);
        },
        activateTab: async (tabId) => {
          const tab = resolveToolTab(tabId);
          if (!tab) throw new Error(`Tab ${tabId} is not available`);
          activateTab(tab.id, true);
          return tabToolInfo(tab);
        },
        closeTab: async (tabId) => {
          const result = await closeTab(tabId, 'agent');
          return result.ok
            ? { closed: true }
            : { closed: false, reason: result.error ?? 'tab-close-failed' };
        },
      });
      const toolManifests = [
        ...DEFAULT_PI_TOOLS,
        ...browserTools.manifests,
        ...tabTools.manifests,
        ...mediaTools.manifests.filter((tool) => tool.name !== 'process_media'),
      ];
      const toolHandlers = {
        ...browserTools.handlers,
        ...tabTools.handlers,
        ...mediaTools.handlers,
      };

      const providerStore = new AgentProviderConfigStore({
        configPath: path.join(app.getPath('userData'), 'agent-provider.json'),
        defaultModel: process.env.PI_AGENT_MODEL || DEFAULT_PI_AGENT_MODEL,
      });
      agentProviderStore = providerStore;
      let settings: AgentProviderSettings | null = null;
      try {
        settings = providerStore.ensureDefault();
        agentProviderSettings = settings;
        cacheProviderSecrets(settings);
        migrateLegacyChatModel(settings);
      } catch (error) {
        console.warn('[agent] provider config invalid:', redactText(String(error)));
      }

      const chat = chatStore;
      const agentManager = agentRunManager;
      const copilot = copilotManager;
      if (chat && agentManager && copilot) {
        automationTaskStore = new AutomationTaskStore({
          store: agentRunStore,
          getSettings: () => agentProviderSettings,
        });
        automationService = new AutomationService({
          store: automationTaskStore,
          chat,
          manager: agentManager,
          copilot,
          getSettings: () => agentProviderSettings,
          checkProvider: (task: AutomationTask) => {
            if (!agentHost) return nt('settings.providerReason.runtimeNotReady');
            const current = agentProviderSettings;
            if (!current) return nt('settings.providerReason.noProvider');
            const provider = current.providers.find((entry) => entry.id === task.providerId);
            if (!provider) return nt('settings.providerReason.providerMissing');
            if (!provider.models.some((model) => model.id === task.modelId)) {
              return nt('settings.providerReason.modelMismatch');
            }
            const availability = providerAvailability(provider);
            return availability.reason ? nt(PROVIDER_REASON_KEYS[availability.reason]) : null;
          },
          onChanged: () => {
            broadcastAutomations();
            broadcastCopilot();
          },
        });
        automationScheduler = new AutomationScheduler({
          store: automationTaskStore,
          service: automationService,
        });
        ensureDefaultAutomations();
      }

      const activeProvider =
        settings?.providers.find((entry) => entry.id === settings?.activeProviderId) ??
        settings?.providers[0] ??
        null;

      const ruleDriver = new RuleBasedAgentDriver({
        manager: agentRunManager,
        getPage: getMediaPage,
        saveCandidates: saveAgentCandidates,
        navigate: navigateAgent,
        isCandidateAllowed: (candidate) => {
          const urls = [candidate.url, candidate.posterUrl].filter((url): url is string =>
            Boolean(url)
          );
          return urls.length > 0 && urls.every((url) => policy.isMediaUrlAllowed(url));
        },
        isPageAllowed: (url) => policy.isMediaUrlAllowed(url),
        maxCandidates: 5,
      });

      if (activeProvider && settings) {
        agentUsingFallback = false;
        const hostSecret = isLocalBaseUrl(activeProvider.baseUrl)
          ? 'local'
          : (providerSecretCache.get(activeProvider.id) ?? null);
        agentHost = new PiAgentHost({
          manager: agentRunManager,
          createTransport: createElectronPiWorkerTransport,
          workerPath: path.join(__dirname, '..', 'pi-worker', 'agent-worker.mjs'),
          agentDir: path.join(app.getPath('userData'), 'agent'),
          provider: providerStore.providerConfig(activeProvider),
          modelId: activeProvider.models[0]?.id ?? DEFAULT_PI_AGENT_MODEL,
          systemPrompt: buildCaptureAgentPrompt(settings.extraInstructions),
          env: hostSecret ? { [PI_PROVIDER_API_KEY_ENV]: hostSecret } : undefined,
          tools: toolManifests,
          toolHandlers: {
            ...toolHandlers,
            ...createWorkspaceTools(() => {
              const root = resolveChatWorkspaceRoot();
              if (!root) throw new Error('AI workspace is unavailable');
              return root;
            }).handlers,
          },
          toolGuard: (toolName) => policy.assertToolAllowed(toolName),
          resolveRunConfig: (run) => {
            if (run.metadata?.origin === 'automation') {
              const taskId = run.metadata.taskId;
              if (typeof taskId !== 'string' || !taskId)
                throw new Error(nt('automation.error.taskIdMissing'));
              const task = automationTaskStore?.get(taskId);
              if (!task) throw new Error(nt('automation.error.taskMissing'));
              const current = agentProviderSettings;
              if (!current) throw new Error(nt('automation.error.noUsableProvider'));
              const provider = current.providers.find((entry) => entry.id === task.providerId);
              if (!provider) throw new Error(nt('automation.error.taskProviderMissing'));
              if (!provider.models.some((model) => model.id === task.modelId)) {
                throw new Error(nt('automation.error.taskModelMissing'));
              }
              if (providerRequiresConsent(provider) && !provider.consent?.granted) {
                throw new Error(nt('automation.error.consentRequired'));
              }
              const local = isLocalBaseUrl(provider.baseUrl);
              const secret = local ? null : providerSecretCache.get(provider.id);
              if (!local && !secret) throw new Error(nt('automation.error.secretMissing'));
              const root = resolveChatWorkspaceRoot();
              let workspaceContext = null;
              let skills: WorkspaceSkill[] | null = null;
              if (root) {
                try {
                  workspaceContext = loadWorkspaceContext(root);
                } catch {
                  workspaceContext = null;
                }
                try {
                  skills = filterEnabledSkills(
                    loadWorkspaceSkills(root).skills,
                    appPreferences.disabledSkills
                  );
                } catch {
                  skills = null;
                }
              }
              return {
                systemPrompt: buildCopilotPrompt({
                  personality: current.personality,
                  skills,
                  workspaceContext,
                }),
                agentDirSuffix: 'automation',
                provider: providerStore.providerConfig(provider),
                modelId: task.modelId,
                env: secret ? { [PI_PROVIDER_API_KEY_ENV]: secret } : undefined,
                tools: filterEnabledTools(
                  [
                    ...DEFAULT_PI_TOOLS,
                    ...READ_ONLY_WORKSPACE_TOOL_MANIFESTS,
                    PROCESS_MEDIA_TOOL_MANIFEST,
                  ],
                  disabledToolSet()
                ),
              };
            }
            if (run.metadata?.origin !== 'copilot') {
              return { tools: filterEnabledTools(toolManifests, disabledToolSet()) };
            }
            const current = agentProviderSettings;
            const selection = effectiveChatSelection();
            if (!current || !selection) throw new Error(nt('automation.error.noUsableProvider'));
            const provider = current.providers.find((entry) => entry.id === selection.providerId);
            if (!provider) throw new Error(nt('settings.providerReason.providerMissing'));
            if (providerRequiresConsent(provider) && !provider.consent?.granted) {
              throw new Error(nt('automation.error.consentRequired'));
            }
            const local = isLocalBaseUrl(provider.baseUrl);
            const secret = local ? null : providerSecretCache.get(provider.id);
            if (!local && !secret) throw new Error(nt('automation.error.secretMissing'));
            const root = resolveChatWorkspaceRoot();
            let workspaceContext = null;
            let skills: WorkspaceSkill[] | null = null;
            if (root) {
              try {
                workspaceContext = loadWorkspaceContext(root);
              } catch {
                workspaceContext = null;
              }
              try {
                skills = filterEnabledSkills(
                  loadWorkspaceSkills(root).skills,
                  appPreferences.disabledSkills
                );
              } catch {
                skills = null;
              }
            }
            const workspaceTools = createWorkspaceTools(() => {
              const currentRoot = resolveChatWorkspaceRoot();
              if (!currentRoot) throw new Error('AI workspace is unavailable');
              return currentRoot;
            });
            return {
              systemPrompt: buildCopilotPrompt({
                personality: current.personality,
                skills,
                workspaceContext,
              }),
              agentDirSuffix: 'copilot',
              provider: providerStore.providerConfig(provider),
              modelId: selection.modelId,
              env: secret ? { [PI_PROVIDER_API_KEY_ENV]: secret } : undefined,
              tools: filterEnabledTools(
                [...toolManifests, ...workspaceTools.manifests],
                disabledToolSet()
              ),
            };
          },
          toolApproval: (request) => {
            const manager = agentRunManager;
            let run;
            try {
              run = manager?.getRun(request.runId);
            } catch {
              run = undefined;
            }
            if (run?.metadata?.origin === 'automation') {
              return automationToolApproval(request.toolName);
            }
            const broker = approvalBroker;
            if (!broker || !manager || !run || run.metadata?.origin !== 'copilot') {
              return { allow: true };
            }
            return broker.gate(request);
          },
          onText: ({ delta }) => broadcastToChat(EVENTS.copilotDelta, delta),
          onAgentEnd: ({ runId, text }) => copilotManager?.handleAssistantText(runId, text),
        });
        broadcastCopilot();
        const fallbackDriver = new FallbackAgentDriver({
          primary: agentHost,
          fallback: ruleDriver,
          onFallback: (error, run) => {
            agentUsingFallback = true;
            console.warn(
              `[agent] Pi unavailable for ${run.id}; using rule fallback: ${redactText(String(error))}`
            );
            if (run.metadata?.origin === 'copilot') return;
            refreshAgentProviderStatus();
          },
        });
        agentRunManager.setDriver(fallbackDriver);
        console.info(
          `[agent] host provider=${activeProvider.id} model=${activeProvider.models[0]?.id ?? '?'}`
        );
      } else {
        agentUsingFallback = true;
        agentRunManager.setDriver(ruleDriver);
        console.info('[agent] no provider configured; using rule-based fallback');
      }

      refreshAgentProviderStatus();

      if (activeProvider && isLocalBaseUrl(activeProvider.baseUrl)) {
        providerCheckTimer = setInterval(() => {
          void checkActiveProvider();
        }, 60_000);
        providerCheckTimer.unref?.();
      }

      signInMonitor = new SignInMonitor({
        getPage: () => {
          const tab = agentRunTargetTabId ? tabById(agentRunTargetTabId) : activePageTab();
          return tab ? createWebContentsSignInPage(tab.view.webContents) : null;
        },
        getActiveRun: () => agentRunManager?.getActiveRun() ?? null,
        onTakeover: async (run, detection) => {
          if (!agentRunManager) return;
          await agentRunManager.requestTakeover(
            run.id,
            detection.kind === 'verification' ? 'verification-required' : 'sign-in-required'
          );
          const tab = agentRunTargetTabId ? tabById(agentRunTargetTabId) : activePageTab();
          if (tab) {
            activateTab(tab.id, true);
            tab.view.webContents.focus();
          }
          console.info(
            `[agent] takeover requested (${detection.kind}); signals=${detection.signals.join(',')}`
          );
        },
        onError: (error) => {
          console.warn('[agent] sign-in monitor:', redactText(String(error)));
        },
      });
      signInMonitor.start();
    }
    backendManager = new BackendManager({
      wsPort: BACKEND_WS_PORT,
      httpPort: BACKEND_HTTP_PORT,
      profile: DESKTOP_PROFILE.profile,
      dataHomePath: DESKTOP_PROFILE.dataHomePath,
      allowRealData: app.isPackaged,
      onState: (state) => {
        broadcastToUi(EVENTS.backendState, state);
        if (state.status === 'running') void syncCaptureConfigFromApp();
      },
      onEvent: (event) => {
        broadcastToUi(EVENTS.backendEvent, event);
        automationScheduler?.handleBackendEvent(event);
      },
    });
    backendManager.start();
    automationScheduler?.start();

    const mediaWorkspace = () => backendManager?.getInfo().workspacePath;
    registerMediaProtocol(session.fromPartition('persist:ui').protocol, mediaWorkspace);
    registerMediaProtocol(session.fromPartition(SHARED_PARTITION).protocol, mediaWorkspace);
    registerTroveProtocol(session.fromPartition('persist:ui').protocol, {
      uiDir: UI_DIR,
      devServerUrl: uiDevServerUrl(),
    });

    await createWindow();
    setupTray();
    setupAutoUpdates();
    mainPhase = 'runtime';
  });
}

app.on('activate', () => {
  if (!win) void createWindow();
  else showMainWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('will-quit', () => {
  publishQuiesced = true;
  if (providerCheckTimer) {
    clearInterval(providerCheckTimer);
    providerCheckTimer = null;
  }
  if (sessionSaveTimer) {
    clearTimeout(sessionSaveTimer);
    sessionSaveTimer = null;
  }
  if (windowStateSaveTimer) {
    clearTimeout(windowStateSaveTimer);
    windowStateSaveTimer = null;
  }
  saveBrowserSessionNow();
  sessionReady = false;
  historyStore?.close();
  historyStore = null;
  reopenStack.clear();
  stopAutoUpdates();
  tray?.destroy();
  tray = null;
  dockIndicator?.dispose();
  dockIndicator = null;
  signInMonitor?.dispose();
  signInMonitor = null;
  approvalBroker?.dropAll(nt('copilot.droppedExit'));
  approvalBroker = null;
  automationScheduler?.stop();
  automationScheduler = null;
  automationService = null;
  automationTaskStore = null;
  copilotManager = null;
  agentHost?.dispose();
  agentHost = null;
  agentRunManager?.dispose();
  agentRunManager = null;
  chatStore = null;
  agentRunStore?.close();
  agentRunStore = null;
});

app.on('before-quit', (event) => {
  if (quitting || !backendManager) return;

  quitting = true;
  event.preventDefault();
  const manager = backendManager;
  backendManager = null;

  void (async () => {
    if (captureManager) {
      await captureManager.stopAll().catch(() => undefined);
    }
    await manager.stop();
    app.quit();
  })();
});
