import type {
  CaptureSessionSnapshot,
  CaptureTargetKind,
  CaptureHoverPreviewInput,
} from '../capture/types';
import type { AgentProfile } from '../session/profiles';
import type { AgentRun, AgentRunEvent, AgentRunEventRecord, AgentStep } from '../agent/types';
import type { ChatDock } from '../window/layout';
import type { ChatSnapshot, ChatThread } from '../copilot/types';
import type { AutomationRunReason, AutomationTaskView } from '../automation/types';
import type { ToolCategoryId } from '../agent/tools/catalog';
import type { WorkspaceSkillDiagnostic, WorkspaceSkillSource } from '../agent/skills';
import type { CrashRecord } from '../diagnostics/crash-log';
import type { BackendState } from '../backend/types';

export type { CrashRecord };

export type { CaptureSessionSnapshot, CaptureHoverPreviewInput };
export type { CaptureTargetKind };

export type CaptureStateSnapshot = CaptureSessionSnapshot;

export type { ToolCategoryId };
export type { ChatDock };
export type { AgentProfile };
export type { AgentRun, AgentRunEvent, AgentRunEventRecord, AgentStep };
export type {
  ChatMessage,
  ChatSnapshot,
  ChatThread,
  ChatToolCard,
  ChatTurn,
  ChatTurnStatus,
  ChatTurnView,
} from '../copilot/types';
export type {
  BackendEvent,
  BackendInfo,
  BackendRequestResult,
  BackendState,
} from '../backend/types';
export type {
  AutomationLastRun,
  AutomationRunReason,
  AutomationTask,
  AutomationTaskInput,
  AutomationTaskPatch,
  AutomationTaskView,
  AutomationTrigger,
  AutomationTriggerKind,
  CapturedFileTrigger,
  CapturedTriggerContext,
} from '../automation/types';

export const IPC = {
  navigate: 'desktop:navigate',
  back: 'desktop:back',
  forward: 'desktop:forward',
  reload: 'desktop:reload',
  stop: 'desktop:stop',
  getState: 'desktop:get-state',
  openDevTools: 'desktop:open-devtools',
  captureStart: 'desktop:capture-start',
  captureStop: 'desktop:capture-stop',
  captureGetState: 'desktop:capture-get-state',
  captureHoverPreview: 'desktop:capture-hover-preview',
  captureHoverPreviewHide: 'desktop:capture-hover-preview-hide',
  backendGetState: 'desktop:backend-get-state',
  backendGetInfo: 'desktop:backend-get-info',
  backendRequest: 'desktop:backend-request',
  backendRestart: 'desktop:backend-restart',
  download: 'desktop:download',
  viewSwitch: 'desktop:view-switch',
  sessionGetInfo: 'desktop:session-get-info',
  sessionSetProfile: 'desktop:session-set-profile',
  clearSiteData: 'desktop:clear-site-data',
  agentGetState: 'desktop:agent-get-state',
  agentStart: 'desktop:agent-start',
  agentPause: 'desktop:agent-pause',
  agentResume: 'desktop:agent-resume',
  agentStop: 'desktop:agent-stop',
  agentTakeover: 'desktop:agent-takeover',
  agentGetEvents: 'desktop:agent-get-events',
  agentListRuns: 'desktop:agent-list-runs',
  agentGetRunDetail: 'desktop:agent-get-run-detail',
  tabsGetState: 'desktop:tabs-get-state',
  tabCreate: 'desktop:tab-create',
  tabClose: 'desktop:tab-close',
  tabActivate: 'desktop:tab-activate',
  tabFavicon: 'desktop:tab-favicon',
  tabSetMuted: 'desktop:tab-set-muted',
  tabContextMenu: 'desktop:tab-context-menu',
  permissionRespond: 'desktop:permission-respond',
  permissionBubbleOpen: 'desktop:permission-bubble-open',
  permissionBubbleDismiss: 'desktop:permission-bubble-dismiss',
  permissionBubbleAnchor: 'desktop:permission-bubble-anchor',
  permissionBubbleHeight: 'desktop:permission-bubble-height',
  permissionBubbleFocus: 'desktop:permission-bubble-focus',
  permissionDecisionsList: 'desktop:permission-decisions-list',
  permissionDecisionsRevoke: 'desktop:permission-decisions-revoke',
  permissionDecisionsClear: 'desktop:permission-decisions-clear',
  findStart: 'desktop:find-start',
  findStop: 'desktop:find-stop',
  findNext: 'desktop:find-next',
  findPrevious: 'desktop:find-previous',
  zoomGet: 'desktop:zoom-get',
  zoomSet: 'desktop:zoom-set',
  zoomReset: 'desktop:zoom-reset',
  agentCheckProvider: 'desktop:agent-check-provider',
  agentConfigGet: 'desktop:agent-config-get',
  agentProviderSave: 'desktop:agent-provider-save',
  agentProviderRemove: 'desktop:agent-provider-remove',
  agentProviderSetActive: 'desktop:agent-provider-set-active',
  agentProviderTest: 'desktop:agent-provider-test',
  agentProviderSetSecret: 'desktop:agent-provider-set-secret',
  agentChatConfigSet: 'desktop:agent-chat-config-set',
  agentWorkspacePick: 'desktop:agent-workspace-pick',
  copilotGetState: 'desktop:copilot-get-state',
  copilotSend: 'desktop:copilot-send',
  copilotControl: 'desktop:copilot-control',
  copilotThreads: 'desktop:copilot-threads',
  copilotCreateThread: 'desktop:copilot-create-thread',
  copilotSwitchThread: 'desktop:copilot-switch-thread',
  copilotRenameThread: 'desktop:copilot-rename-thread',
  copilotPinThread: 'desktop:copilot-pin-thread',
  copilotListModels: 'desktop:copilot-list-models',
  copilotSetModel: 'desktop:copilot-set-model',
  copilotSetPermissionMode: 'desktop:copilot-set-permission-mode',
  copilotResolveApproval: 'desktop:copilot-resolve-approval',
  confirmRespond: 'desktop:confirm-respond',
  appSetPanelState: 'desktop:app-set-panel-state',
  appGetPanelState: 'desktop:app-get-panel-state',
  capturePanelWidth: 'desktop:capture-panel-width',
  appGetPreferences: 'desktop:app-get-preferences',
  appSetTheme: 'desktop:app-set-theme',
  appSetLaunchAtLogin: 'desktop:app-set-launch-at-login',
  appSetLanguage: 'desktop:app-set-language',
  appSetKeychainAutofill: 'desktop:app-set-keychain-autofill',
  keychainAutofillState: 'desktop:keychain-autofill-state',
  keychainFillList: 'desktop:keychain-fill-list',
  keychainFill: 'desktop:keychain-fill',
  appGetHostLocale: 'desktop:app-get-host-locale',
  windowGetChrome: 'desktop:window-get-chrome',
  windowGetGlass: 'desktop:window-get-glass',
  windowToggleZoom: 'desktop:window-toggle-zoom',
  chromePopover: 'desktop:chrome-popover',
  toolsMenuState: 'desktop:tools-menu-state',
  toolsMenuAction: 'desktop:tools-menu-action',
  omniboxQuery: 'desktop:omnibox-query',
  omniboxSnapshot: 'desktop:omnibox-snapshot',
  omniboxSession: 'desktop:omnibox-session',
  omniboxAccept: 'desktop:omnibox-accept',
  omniboxHighlight: 'desktop:omnibox-highlight',
  omniboxClose: 'desktop:omnibox-close',
  omniboxContextMenu: 'desktop:omnibox-context-menu',
  omniboxRemoveHistory: 'desktop:omnibox-remove-history',
  omniboxClearHistory: 'desktop:omnibox-clear-history',
  omniboxSetSearchEngine: 'desktop:omnibox-set-search-engine',
  automationsList: 'desktop:automations-list',
  automationsCreate: 'desktop:automations-create',
  automationsUpdate: 'desktop:automations-update',
  automationsDelete: 'desktop:automations-delete',
  automationsRun: 'desktop:automations-run',
  toolsList: 'desktop:tools-list',
  toolsUpdate: 'desktop:tools-update',
  skillsList: 'desktop:skills-list',
  skillsUpdate: 'desktop:skills-update',
  skillsImport: 'desktop:skills-import',
  skillsRemove: 'desktop:skills-remove',
  diagnosticsGetReport: 'desktop:diagnostics-get-report',
  diagnosticsOpenLogs: 'desktop:diagnostics-open-logs',
} as const;

export const EVENTS = {
  state: 'desktop:state',
  focusAddressBar: 'desktop:focus-address-bar',
  captureState: 'desktop:capture-state',
  backendState: 'desktop:backend-state',
  backendEvent: 'desktop:backend-event',
  agentEvent: 'desktop:agent-event',
  agentProvider: 'desktop:agent-provider',
  tabs: 'desktop:tabs',
  permissionQueue: 'desktop:permission-queue',
  permissionBubbleState: 'desktop:permission-bubble-state',
  copilot: 'desktop:copilot',
  copilotDelta: 'desktop:copilot-delta',
  copilotThinkingDelta: 'desktop:copilot-thinking-delta',
  panels: 'desktop:panels',
  confirmRequest: 'desktop:confirm-request',
  confirmResolved: 'desktop:confirm-resolved',
  findResult: 'desktop:find-result',
  focusFind: 'desktop:focus-find',
  zoom: 'desktop:zoom',
  windowChrome: 'desktop:window-chrome',
  glass: 'desktop:glass',
  omniboxResults: 'desktop:omnibox-results',
  omniboxHighlight: 'desktop:omnibox-highlight-event',
  omniboxClosed: 'desktop:omnibox-closed',
  omniboxPasteAndGo: 'desktop:omnibox-paste-and-go',
  toolsMenuSnapshot: 'desktop:tools-menu-snapshot',
  toolsMenuActionEvent: 'desktop:tools-menu-action-event',
  automations: 'desktop:automations',
  tools: 'desktop:tools',
  skills: 'desktop:skills',
  keychainAutofillChanged: 'desktop:keychain-autofill-changed',
} as const;

export interface NavigationState {
  url: string;
  title: string;
  loading: boolean;
  /** 0–1 estimate of the active tab's page load; 0 when idle. */
  loadProgress: number;
  canGoBack: boolean;
  canGoForward: boolean;
  error: string | null;
  view: 'page';
}

export interface SessionInfo {
  view: 'page';
  profile: AgentProfile;
  sharedPartition: string;
  agentPartition: string;
}

export interface BrowserTabState {
  id: string;
  /** A web page tab or a trusted `trove://` internal page tab. */
  kind: 'page' | 'internal';
  /** Internal route id when the tab shows a known route. */
  route: string | null;
  title: string;
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  error: string | null;
  active: boolean;
  closable: boolean;
  owner: 'user' | 'agent';
  capturing: boolean;
  /** First favicon URL the page declared, or null when it declared none. */
  faviconUrl: string | null;
  /** The page is producing audio right now. */
  audible: boolean;
  muted: boolean;
  /** False only for `http:` pages; local and non-web origins are not warnings. */
  secure: boolean;
  /** Main-frame URL being navigated to, while a navigation has not committed. */
  pendingUrl: string | null;
}

export interface TabsState {
  tabs: BrowserTabState[];
  activeTabId: string | null;
}

export interface TabCreateInput {
  url?: string | null;
}

export interface TabActionResult {
  ok: boolean;
  error?: string;
  state?: TabsState;
  info?: SessionInfo;
}

/** Cached strip icon for a declared favicon URL, resolved by the main process. */
export interface TabFaviconResult {
  ok: boolean;
  dataUrl: string | null;
  error?: string;
}

export interface PermissionRequestState {
  id: string;
  /** Page tab that requested the permission; null when no tracked tab owns it. */
  tabId: string | null;
  permission: string;
  origin: string;
  requestingUrl: string;
}

export interface PermissionQueueSnapshot {
  requests: PermissionRequestState[];
}

/** What the address-bar bubble shows; `pending` counts the same tab's later requests. */
export interface PermissionBubbleState {
  request: PermissionRequestState | null;
  pending: number;
}

export interface SitePermissionDecision {
  origin: string;
  permission: string;
  allowed: boolean;
  decidedAt: number;
}

export interface SitePermissionDecisionsResult {
  ok: boolean;
  decisions?: SitePermissionDecision[];
  error?: string;
}

export interface FindResultState {
  activeTabId: string | null;
  requestId: number;
  matches: number;
  activeMatchOrdinal: number;
  finalUpdate: boolean;
}

export interface ZoomState {
  level: number;
  percent: number;
}

export type SearchEngineId = 'google' | 'bing' | 'duckduckgo' | 'baidu';

export type ThemeMode = 'system' | 'light' | 'dark';

/** Interface language persisted through the renderer; `null` means host detection. */
export type AppLanguage = 'zh-CN' | 'en';

export interface ThemeStateInput {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
}

export interface ChatSelection {
  providerId: string;
  modelId: string;
}

export interface AppPreferences {
  launchAtLogin: boolean;
  chatOpen: boolean;
  activeChatThread: string | null;
  chatSelection: ChatSelection | null;
  chatPermissionMode: ChatPermissionMode;
  captureOpen: boolean;
  /** Persisted preferred Capture panel width; the effective width is clamped at layout time. */
  capturePanelWidth: number;
  searchEngine: SearchEngineId;
  themeMode: ThemeMode;
  language: AppLanguage | null;
  keychainAutofill: boolean;
  disabledTools: string[];
  disabledSkills: string[];
  automationSeedVersion: number;
  sitePermissions: SitePermissionDecision[];
}

export interface KeychainAutofillLabels {
  fill: string;
  noAccounts: string;
  loading: string;
  denied: string;
  notFound: string;
  timeout: string;
  unavailable: string;
  failed: string;
}

export interface KeychainAutofillState {
  enabled: boolean;
  labels: KeychainAutofillLabels;
}

export interface KeychainFillListResult {
  ok: boolean;
  accounts?: string[];
}

export type KeychainFillReason =
  | 'unavailable'
  | 'invalid'
  | 'not-found'
  | 'denied'
  | 'timeout'
  | 'failed';

export interface KeychainFillResult {
  ok: boolean;
  username?: string;
  password?: string;
  reason?: KeychainFillReason;
}

export interface OmniboxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ToolsMenuItemKey = 'find' | 'zoom-out' | 'zoom-in' | 'zoom-reset';

export type ToolsMenuItemIcon = 'search' | 'zoom-out' | 'zoom-in' | 'reset' | 'check';

export interface ToolsMenuItemModel {
  key: ToolsMenuItemKey;
  label: string;
  icon: ToolsMenuItemIcon;
  shortcut?: string;
  dividerBefore?: boolean;
  checked?: boolean;
  disabled?: boolean;
}

export interface ToolsMenuSnapshot {
  items: ToolsMenuItemModel[];
  /** The More (three-dot) toolbar button rect in window coordinates. */
  anchor: OmniboxRect;
}

export type ToolsMenuStateInput = { open: false } | { open: true; snapshot: ToolsMenuSnapshot };

export type ToolsMenuAction = { type: 'select'; key: ToolsMenuItemKey } | { type: 'close' };

const TOOLS_MENU_LABEL_MAX_LENGTH = 96;
const TOOLS_MENU_SHORTCUT_MAX_LENGTH = 8;
const TOOLS_MENU_ITEM_KEYS: ToolsMenuItemKey[] = ['find', 'zoom-out', 'zoom-in', 'zoom-reset'];
const TOOLS_MENU_ITEM_ICONS: ToolsMenuItemIcon[] = [
  'search',
  'zoom-out',
  'zoom-in',
  'reset',
  'check',
];

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Parses the untrusted tools-menu state push; returns null when unusable. */
export function normalizeToolsMenuStateInput(raw: unknown): ToolsMenuStateInput | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const input = raw as { open?: unknown; snapshot?: unknown };
  if (typeof input.open !== 'boolean') return null;
  if (!input.open) return { open: false };
  const snapshot = input.snapshot as { items?: unknown; anchor?: unknown } | undefined;
  const rawItems = Array.isArray(snapshot?.items) ? snapshot?.items : null;
  const rawAnchor = snapshot?.anchor as Record<string, unknown> | undefined;
  if (!rawItems || rawItems.length === 0 || typeof rawAnchor !== 'object' || rawAnchor === null) {
    return null;
  }
  const x = finiteNumber(rawAnchor.x);
  const y = finiteNumber(rawAnchor.y);
  const width = finiteNumber(rawAnchor.width);
  const height = finiteNumber(rawAnchor.height);
  if (x === null || y === null || width === null || height === null) return null;
  const items: ToolsMenuItemModel[] = [];
  for (const rawItem of rawItems) {
    const item = rawItem as Record<string, unknown> | null;
    if (typeof item !== 'object' || item === null) continue;
    if (!TOOLS_MENU_ITEM_KEYS.includes(item.key as ToolsMenuItemKey)) continue;
    if (typeof item.label !== 'string' || !item.label) continue;
    if (!TOOLS_MENU_ITEM_ICONS.includes(item.icon as ToolsMenuItemIcon)) continue;
    items.push({
      key: item.key as ToolsMenuItemKey,
      label: item.label.slice(0, TOOLS_MENU_LABEL_MAX_LENGTH),
      icon: item.icon as ToolsMenuItemIcon,
      ...(typeof item.shortcut === 'string'
        ? { shortcut: item.shortcut.slice(0, TOOLS_MENU_SHORTCUT_MAX_LENGTH) }
        : {}),
      ...(item.dividerBefore === true ? { dividerBefore: true } : {}),
      ...(item.checked === true ? { checked: true } : {}),
      ...(item.disabled === true ? { disabled: true } : {}),
    });
  }
  if (!items.length) return null;
  if (items.length > 12) return null;
  return {
    open: true,
    snapshot: { items, anchor: { x, y, width, height } },
  };
}

/** Parses the untrusted tools-menu action reported by the panel. */
export function normalizeToolsMenuAction(raw: unknown): ToolsMenuAction | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const action = raw as { type?: unknown; key?: unknown };
  if (action.type === 'close') return { type: 'close' };
  if (action.type === 'select' && TOOLS_MENU_ITEM_KEYS.includes(action.key as ToolsMenuItemKey)) {
    return { type: 'select', key: action.key as ToolsMenuItemKey };
  }
  return null;
}

export type OmniboxSuggestionKind = 'search' | 'url' | 'tab' | 'history';

export interface OmniboxSuggestion {
  id: string;
  kind: OmniboxSuggestionKind;
  title: string;
  url?: string;
  tabId?: string;
  subtitle?: string;
}

export interface OmniboxResults {
  suggestions: OmniboxSuggestion[];
  inline: string | null;
  query?: string;
}

export interface OmniboxQueryInput {
  query: string;
  rect: OmniboxRect;
}

export interface OmniboxQueryResult extends IpcResult, OmniboxResults {}

export interface OmniboxSnapshotResult extends IpcResult, OmniboxResults {
  selectedIndex: number;
  visible: boolean;
  bounds?: OmniboxRect;
  topmost?: boolean;
}

export interface OmniboxAcceptInput {
  id?: string;
  index?: number;
  newTab?: boolean;
}

export interface OmniboxHighlightInput {
  index: number;
}

export interface OmniboxHistoryInput {
  url: string;
}

export interface OmniboxSearchEngineInput {
  engine: SearchEngineId;
}

export interface OmniboxPreferenceResult extends IpcResult {
  preferences?: AppPreferences;
}

export function isSearchEngineId(value: unknown): value is SearchEngineId {
  return value === 'google' || value === 'bing' || value === 'duckduckgo' || value === 'baidu';
}

export interface PanelState {
  chatOpen: boolean;
  captureOpen: boolean;
  chatDock: ChatDock;
}

export interface PanelStateResult extends IpcResult {
  panels?: PanelState;
}

export interface WindowChromeState {
  fullscreen: boolean;
  customTitlebar: boolean;
}

/** macOS translucent-material backend currently driving the window. */
export type GlassBackend = 'liquid' | 'vibrancy' | 'opaque';

/** `classic` is the pre-macOS-26 visual-effect material. */
export type GlassMaterialStyle = 'clear' | 'regular' | 'classic' | 'none';

export interface GlassState {
  /** True when the native material is visible behind the chrome and chat. */
  active: boolean;
  backend: GlassBackend;
  /** Which material renders behind the chrome; `none` when glass is off. */
  materialStyle: GlassMaterialStyle;
  /** Human-readable reason for the current backend/active choice. */
  reason: string;
  fullscreen: boolean;
}

export interface ConfirmRequestState {
  id: string;
  title: string;
  message: string;
  confirmLabel: string;
  denyLabel: string;
}

export type CopilotAction = 'pause' | 'resume' | 'stop' | 'takeover';

export type ChatPermissionMode = 'auto' | 'ask' | 'full';

export type ChatApprovalDecision = 'allow' | 'deny';

export interface ChatApprovalState {
  id: string;
  title: string;
  source: string;
  toolName: string;
  arguments: string;
}

export interface CopilotThreadsResult {
  ok: boolean;
  error?: string;
  threads?: ChatThread[];
}

export type AgentProviderApiKind =
  | 'openai-completions'
  | 'openai-responses'
  | 'anthropic-messages'
  | 'google-generative-ai';

export interface AgentProviderModelInfo {
  id: string;
  name?: string;
  contextWindow?: number;
  maxTokens?: number;
}

export interface AgentProviderDraft {
  id: string;
  name: string;
  preset?: string | null;
  api: AgentProviderApiKind;
  baseUrl: string;
  models: AgentProviderModelInfo[];
  headers?: Record<string, string>;
  authHeader?: boolean;
  consentGranted?: boolean;
}

/** Stable code explaining why a provider cannot be used; the renderer localizes it. */
export type AgentProviderUnavailableReason =
  | 'consent-required'
  | 'secret-missing'
  | 'local-unreachable'
  | 'runtime-not-ready'
  | 'no-provider'
  | 'no-usable-provider'
  | 'provider-missing'
  | 'model-mismatch';

/** Stable outcome code for a provider connection test; the renderer localizes it. */
export type AgentProviderTestCode =
  | 'connected'
  | 'secret-missing'
  | 'unauthorized'
  | 'http-error'
  | 'unreachable';

export interface AgentProviderSummary extends AgentProviderDraft {
  active: boolean;
  local: boolean;
  hasSecret: boolean;
  available: boolean;
  reason: AgentProviderUnavailableReason | null;
}

export interface AgentPersonalityState {
  presetId: string;
  instructions: string | null;
}

export interface AgentChatConfigState {
  personality: AgentPersonalityState;
  workingDir: string | null;
  defaultWorkingDir: string;
  agentsMdPresent: boolean;
}

export interface AgentConfigSnapshot {
  providers: AgentProviderSummary[];
  activeProviderId: string;
  chatSelection: ChatSelection | null;
  chat: AgentChatConfigState;
}

export interface AgentConfigResult extends IpcResult {
  config?: AgentConfigSnapshot;
}

export interface AgentProviderTestResult extends IpcResult {
  reachable?: boolean;
  status?: number | null;
  models?: string[];
  code?: AgentProviderTestCode;
}

export interface AgentWorkspacePickResult extends IpcResult {
  path?: string | null;
}

export interface CopilotModelOption {
  providerId: string;
  providerName: string;
  modelId: string;
  label: string;
  vision?: boolean;
}

export interface CopilotModelsResult extends IpcResult {
  models?: CopilotModelOption[];
  selection?: ChatSelection | null;
}

export interface CopilotThreadActionResult {
  ok: boolean;
  error?: string;
  state?: CopilotState;
}

export interface AutomationListResult extends IpcResult {
  tasks?: AutomationTaskView[];
}

export interface AutomationMutationResult extends IpcResult {
  task?: AutomationTaskView;
  tasks?: AutomationTaskView[];
}

export interface AutomationRunResult extends IpcResult {
  reason?: AutomationRunReason;
  threadId?: string;
  turnId?: string;
}

export interface AutomationEventPayload {
  tasks: AutomationTaskView[];
}

export interface ToolCatalogEntry {
  name: string;
  label: string;
  description: string;
  category: ToolCategoryId;
  access: 'read' | 'write';
  enabled: boolean;
}

export interface ToolCatalogSnapshot {
  tools: ToolCatalogEntry[];
  disabledTools: string[];
}

export interface ToolCatalogResult extends IpcResult {
  catalog?: ToolCatalogSnapshot;
}

export interface ToolsEventPayload {
  disabledTools: string[];
}

export interface SkillCatalogEntry {
  name: string;
  description: string;
  path: string;
  source: WorkspaceSkillSource;
  bodyBytes: number;
  enabled: boolean;
}

export interface SkillCatalog {
  root: string | null;
  skills: SkillCatalogEntry[];
  diagnostics: WorkspaceSkillDiagnostic[];
}

export interface SkillCatalogResult extends IpcResult {
  catalog?: SkillCatalog;
}

export type SkillImportKind = 'files' | 'folder';

export type SkillImportSkipReason =
  | 'conflict'
  | 'invalid'
  | 'too-large'
  | 'non-text'
  | 'unreadable'
  | 'limit';

export interface SkillImportSkip {
  path: string;
  reason: SkillImportSkipReason;
  message: string;
}

export interface SkillImportResult {
  imported: string[];
  skipped: SkillImportSkip[];
}

export interface SkillImportResponse extends IpcResult {
  result?: SkillImportResult;
  catalog?: SkillCatalog;
}

export interface SkillRemoveResponse extends IpcResult {
  catalog?: SkillCatalog;
}

export interface SkillsEventPayload {
  catalog: SkillCatalog;
}

export interface CopilotState extends ChatSnapshot {
  available: boolean;
  provider: AgentProviderStatus | null;
  activeTab: BrowserTabState | null;
  agentTargetTab: BrowserTabState | null;
  tabs: BrowserTabState[];
  queuedCount: number;
  modelId: string | null;
  providerId: string | null;
  providerName: string | null;
  selection: ChatSelection | null;
  permissionMode: ChatPermissionMode;
  pendingApproval: ChatApprovalState | null;
}

export interface AgentStartInput {
  goal: string;
  targetUrl?: string | null;
}

export interface AgentActionResult {
  ok: boolean;
  error?: string;
  run?: AgentRun;
}

export interface AgentPanelState {
  available: boolean;
  activeRun: AgentRun | null;
  currentRun: AgentRun | null;
  runs: AgentRun[];
  provider: AgentProviderStatus | null;
}

export interface AgentProviderStatus {
  providerId: string | null;
  providerName: string | null;
  modelId: string | null;
  baseUrl: string | null;
  local: boolean;
  available: boolean;
  degraded: boolean;
  reason: AgentProviderUnavailableReason | null;
  checkedAt: number;
}

export interface AgentEventsResult {
  ok: boolean;
  error?: string;
  events?: AgentRunEventRecord[];
}

export interface AgentRunListResult {
  ok: boolean;
  error?: string;
  runs?: AgentRun[];
  activeRunId?: string | null;
}

export interface AgentRunDetail {
  run: AgentRun;
  steps: AgentStep[];
  events: AgentRunEventRecord[];
}

export interface AgentRunDetailResult {
  ok: boolean;
  error?: string;
  detail?: AgentRunDetail;
}

export interface IpcResult {
  ok: boolean;
  error?: string;
}

/**
 * Snapshot the diagnostics panel exports to the renderer. All string values
 * are produced main-side from already-redacted sources (crash-log records)
 * or fixed metadata, so the clipboard copy needs no second pass.
 */
export interface DiagnosticsReport {
  appVersion: string;
  electronVersion: string;
  nodeVersion: string;
  chromiumVersion: string;
  profile: string;
  dataHomePath: string;
  userDataPath: string;
  logDir: string | null;
  workspacePath: string | null;
  backend: BackendState | null;
  recentErrors: CrashRecord[];
}

export interface DiagnosticsReportResult extends IpcResult {
  report?: DiagnosticsReport;
}

export function normalizeNavigationUrl(raw: string): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function isAllowedNavigationUrl(raw: string): boolean {
  return normalizeNavigationUrl(raw) !== null;
}

export function sanitizeHoverPreviewInput(raw: unknown): CaptureHoverPreviewInput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const width =
    typeof record.width === 'number' && Number.isFinite(record.width)
      ? Math.round(record.width)
      : null;
  const height =
    typeof record.height === 'number' && Number.isFinite(record.height)
      ? Math.round(record.height)
      : null;
  const anchorTop =
    typeof record.anchorTop === 'number' && Number.isFinite(record.anchorTop)
      ? Math.round(record.anchorTop)
      : null;
  if (width === null || height === null || anchorTop === null) return null;
  if (width < 40 || width > 2000 || height < 40 || height > 2000) return null;
  if (anchorTop < 0 || anchorTop > 20000) return null;

  const error = record.error === true;
  const rawUrl = typeof record.url === 'string' ? record.url.trim() : '';
  if (!error) {
    if (rawUrl.length === 0 || rawUrl.length > 8192) return null;
    if (!/^(https?:|data:)/i.test(rawUrl)) return null;
  }
  return {
    url: rawUrl.length > 0 ? rawUrl : undefined,
    error: error || undefined,
    width,
    height,
    anchorTop,
  };
}
