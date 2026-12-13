import type { Session } from 'electron';
import type { PermissionQueueSnapshot, SitePermissionDecision } from './ipc/contract';

export const PERMISSION_TIMEOUT_MS = 30_000;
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
  origin: string;
  permission: string;
  requestingUrl: string;
  callback: (allowed: boolean) => void;
  timer: NodeJS.Timeout;
}

export interface PermissionQueueOptions {
  store: PermissionDecisionStore;
  emit: (snapshot: PermissionQueueSnapshot) => void;
  timeoutMs?: number;
}

export class PermissionQueue {
  private readonly store: PermissionDecisionStore;
  private readonly emit: (snapshot: PermissionQueueSnapshot) => void;
  private readonly timeoutMs: number;
  private pending: PendingPermission[] = [];
  private counter = 0;
  private notice: PermissionQueueSnapshot['notice'] = null;

  constructor(options: PermissionQueueOptions) {
    this.store = options.store;
    this.emit = options.emit;
    this.timeoutMs = options.timeoutMs ?? PERMISSION_TIMEOUT_MS;
  }

  request(
    input: { origin: string; permission: string; requestingUrl: string },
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
    const timer = setTimeout(() => this.expire(id), this.timeoutMs);
    this.pending.push({ id, ...input, callback, timer });
    this.notice = null;
    this.publish();
  }

  respond(id: string, allowed: boolean): boolean {
    const index = this.pending.findIndex((entry) => entry.id === id);
    if (index === -1) return false;
    const [entry] = this.pending.splice(index, 1);
    clearTimeout(entry.timer);
    this.store.set(entry.origin, entry.permission, allowed);
    this.notice = null;
    entry.callback(allowed);
    this.publish();
    return true;
  }

  isIdle(): boolean {
    return this.pending.length === 0;
  }

  snapshot(): PermissionQueueSnapshot {
    const head = this.pending[0];
    return {
      current: head
        ? {
            id: head.id,
            origin: head.origin,
            permission: head.permission,
            requestingUrl: head.requestingUrl,
          }
        : null,
      pending: Math.max(0, this.pending.length - 1),
      notice: this.notice,
    };
  }

  dispose(): void {
    for (const entry of this.pending) {
      clearTimeout(entry.timer);
      entry.callback(false);
    }
    this.pending = [];
    this.notice = null;
  }

  private expire(id: string): void {
    const index = this.pending.findIndex((entry) => entry.id === id);
    if (index === -1) return;
    const [entry] = this.pending.splice(index, 1);
    entry.callback(false);
    this.notice = { origin: entry.origin, permission: entry.permission };
    this.publish();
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
      },
      callback
    );
  });
  target.setPermissionCheckHandler((_webContents, permission) => {
    return ALLOWED_PERMISSIONS.has(permission);
  });
}
