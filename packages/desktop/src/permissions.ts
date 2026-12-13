import type { Session, WebContents } from 'electron';
import type { PermissionQueueSnapshot, SitePermissionDecision } from './ipc/contract';

export const MAX_SITE_PERMISSION_DECISIONS = 200;

export const ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set([
  'fullscreen',
  'clipboard-sanitized-write',
]);

const KNOWN_PERMISSIONS: ReadonlySet<string> = new Set([
  'captured-surface-control',
  'clipboard-read',
  'clipboard-sanitized-write',
  'display-capture',
  'fileSystem',
  'fullscreen',
  'geolocation',
  'hid',
  'idle-detection',
  'keyboardLock',
  'local-fonts',
  'local-network-access',
  'media',
  'mediaKeySystem',
  'midi',
  'midiSysex',
  'notifications',
  'openExternal',
  'persistent-storage',
  'pointerLock',
  'serial',
  'speaker-selection',
  'storage-access',
  'top-level-storage-access',
  'unknown',
  'usb',
  'web-app-installation',
  'window-controls-overlay',
  'window-management',
]);

export interface PermissionDecisionStore {
  get(origin: string, permission: string): boolean | undefined;
  set(origin: string, permission: string, allowed: boolean): void;
  remove(origin: string, permission: string): boolean;
  clear(): void;
  list(): SitePermissionDecision[];
}

export function decisionKey(origin: string, permission: string): string {
  return `${origin}|${permission}`;
}

export function permissionOriginOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return rawUrl;
  }
}

export function isStorableOrigin(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === value;
  } catch {
    return false;
  }
}

export function isKnownPermission(value: unknown): value is string {
  return typeof value === 'string' && KNOWN_PERMISSIONS.has(value);
}

export function sanitizeSitePermissions(raw: unknown): SitePermissionDecision[] {
  if (!Array.isArray(raw)) return [];
  const byKey = new Map<string, SitePermissionDecision>();
  for (const candidate of raw) {
    if (!candidate || typeof candidate !== 'object') continue;
    const record = candidate as Record<string, unknown>;
    if (!isStorableOrigin(record.origin)) continue;
    if (!isKnownPermission(record.permission)) continue;
    if (typeof record.allowed !== 'boolean') continue;
    const decidedAt =
      typeof record.decidedAt === 'number' && Number.isFinite(record.decidedAt)
        ? record.decidedAt
        : Date.now();
    byKey.set(decisionKey(record.origin, record.permission), {
      origin: record.origin,
      permission: record.permission,
      allowed: record.allowed,
      decidedAt,
    });
  }
  const decisions = [...byKey.values()].sort((a, b) => a.decidedAt - b.decidedAt);
  return decisions.slice(-MAX_SITE_PERMISSION_DECISIONS);
}

export function createMemoryPermissionStore(
  initial: SitePermissionDecision[] = [],
  onChange?: () => void
): PermissionDecisionStore {
  const entries = new Map<string, SitePermissionDecision>();
  for (const decision of initial) {
    entries.set(decisionKey(decision.origin, decision.permission), decision);
  }

  const changed = () => onChange?.();

  return {
    get(origin, permission) {
      return entries.get(decisionKey(origin, permission))?.allowed;
    },
    set(origin, permission, allowed) {
      const key = decisionKey(origin, permission);
      const existing = entries.get(key);
      if (existing && existing.allowed === allowed) return;
      entries.set(key, { origin, permission, allowed, decidedAt: Date.now() });
      while (entries.size > MAX_SITE_PERMISSION_DECISIONS) {
        const oldest = [...entries.values()].reduce((a, b) => (a.decidedAt <= b.decidedAt ? a : b));
        entries.delete(decisionKey(oldest.origin, oldest.permission));
      }
      changed();
    },
    remove(origin, permission) {
      const removed = entries.delete(decisionKey(origin, permission));
      if (removed) changed();
      return removed;
    },
    clear() {
      if (entries.size === 0) return;
      entries.clear();
      changed();
    },
    list() {
      return [...entries.values()]
        .map((entry) => ({ ...entry }))
        .sort((a, b) => b.decidedAt - a.decidedAt);
    },
  };
}

interface PendingPermission {
  id: string;
  tabId: string | null;
  origin: string;
  permission: string;
  requestingUrl: string;
  callback: (allowed: boolean) => void;
}

export interface PermissionQueueOptions {
  store: PermissionDecisionStore;
  emit: (snapshot: PermissionQueueSnapshot) => void;
  /** Maps the requesting web contents to its page tab, when one is tracked. */
  tabIdFor?: (contents: WebContents) => string | null;
}

export class PermissionQueue {
  private readonly store: PermissionDecisionStore;
  private readonly emit: (snapshot: PermissionQueueSnapshot) => void;
  private readonly tabIdFor: ((contents: WebContents) => string | null) | undefined;
  private pending: PendingPermission[] = [];
  private counter = 0;

  constructor(options: PermissionQueueOptions) {
    this.store = options.store;
    this.emit = options.emit;
    this.tabIdFor = options.tabIdFor;
  }

  tabIdForContents(contents: WebContents): string | null {
    return this.tabIdFor ? this.tabIdFor(contents) : null;
  }

  request(
    input: {
      origin: string;
      permission: string;
      requestingUrl: string;
      tabId?: string | null;
    },
    callback: (allowed: boolean) => void
  ): void {
    if (ALLOWED_PERMISSIONS.has(input.permission)) {
      callback(true);
      return;
    }
    const decision = this.store.get(input.origin, input.permission);
    if (decision !== undefined) {
      callback(decision);
      return;
    }
    const id = `permission-${++this.counter}`;
    this.pending.push({
      id,
      tabId: input.tabId ?? null,
      origin: input.origin,
      permission: input.permission,
      requestingUrl: input.requestingUrl,
      callback,
    });
    this.publish();
  }

  respond(id: string, allowed: boolean): boolean {
    const index = this.pending.findIndex((entry) => entry.id === id);
    if (index === -1) return false;
    const [entry] = this.pending.splice(index, 1);
    this.store.set(entry.origin, entry.permission, allowed);
    entry.callback(allowed);
    this.publish();
    return true;
  }

  /** Resolves a closing or navigating tab's pending requests as denied, without a decision. */
  resolveTab(tabId: string): number {
    const resolved = this.pending.filter((entry) => entry.tabId === tabId);
    if (resolved.length === 0) return 0;
    this.pending = this.pending.filter((entry) => entry.tabId !== tabId);
    for (const entry of resolved) entry.callback(false);
    this.publish();
    return resolved.length;
  }

  isIdle(): boolean {
    return this.pending.length === 0;
  }

  snapshot(): PermissionQueueSnapshot {
    return {
      requests: this.pending.map((entry) => ({
        id: entry.id,
        tabId: entry.tabId,
        origin: entry.origin,
        permission: entry.permission,
        requestingUrl: entry.requestingUrl,
      })),
    };
  }

  dispose(): void {
    for (const entry of this.pending) {
      entry.callback(false);
    }
    this.pending = [];
  }

  private publish(): void {
    this.emit(this.snapshot());
  }
}

export function installSessionPermissionHandlers(target: Session, queue: PermissionQueue): void {
  target.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl =
      typeof details?.requestingUrl === 'string' && details.requestingUrl
        ? details.requestingUrl
        : webContents.getURL();
    queue.request(
      {
        origin: permissionOriginOf(requestingUrl),
        permission,
        requestingUrl,
        tabId: queue.tabIdForContents(webContents),
      },
      callback
    );
  });
  target.setPermissionCheckHandler((_webContents, permission) => {
    return ALLOWED_PERMISSIONS.has(permission);
  });
}
