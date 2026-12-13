import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from 'electron';
import {
  ALLOWED_PERMISSIONS,
  createMemoryPermissionStore,
  installSessionPermissionHandlers,
  PermissionQueue,
  permissionOriginOf,
  sanitizeSitePermissions,
} from '../src/permissions';
import type { PermissionQueueSnapshot } from '../src/ipc/contract';

interface Harness {
  queue: PermissionQueue;
  snapshots: PermissionQueueSnapshot[];
  answers: boolean[];
}

function harness(timeoutMs?: number): Harness {
  const store = createMemoryPermissionStore();
  const snapshots: PermissionQueueSnapshot[] = [];
  const queue = new PermissionQueue({
    store,
    emit: (snapshot) => snapshots.push(snapshot),
    timeoutMs,
  });
  return { queue, snapshots, answers: [] };
}

describe('PermissionQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('grants allowlisted permissions without enqueueing', () => {
    const { queue, snapshots } = harness();
    const answers: boolean[] = [];
    queue.request(
      {
        origin: 'https://a.example',
        permission: 'fullscreen',
        requestingUrl: 'https://a.example/x',
      },
      (allowed) => answers.push(allowed)
    );
    expect(answers).toEqual([true]);
    expect(snapshots).toHaveLength(0);
    expect(queue.isIdle()).toBe(true);
    expect(ALLOWED_PERMISSIONS.has('fullscreen')).toBe(true);
  });

  it('answers from a stored decision without enqueueing', () => {
    const store = createMemoryPermissionStore();
    store.set('https://a.example', 'notifications', false);
    const snapshots: PermissionQueueSnapshot[] = [];
    const queue = new PermissionQueue({ store, emit: (s) => snapshots.push(s) });
    const answers: boolean[] = [];
    queue.request(
      {
        origin: 'https://a.example',
        permission: 'notifications',
        requestingUrl: 'https://a.example/',
      },
      (allowed) => answers.push(allowed)
    );
    expect(answers).toEqual([false]);
    expect(snapshots).toHaveLength(0);
  });

  it('keeps concurrent requests in FIFO order and exposes the pending count', () => {
    const { queue, snapshots } = harness();
    const answers: Array<[string, boolean]> = [];
    queue.request(
      {
        origin: 'https://a.example',
        permission: 'notifications',
        requestingUrl: 'https://a.example/',
      },
      (allowed) => answers.push(['a', allowed])
    );
    queue.request(
      {
        origin: 'https://b.example',
        permission: 'notifications',
        requestingUrl: 'https://b.example/',
      },
      (allowed) => answers.push(['b', allowed])
    );

    const last = snapshots.at(-1)!;
    expect(last.current?.origin).toBe('https://a.example');
    expect(last.pending).toBe(1);

    expect(queue.respond(last.current!.id, true)).toBe(true);
    expect(answers).toEqual([['a', true]]);
    const afterFirst = snapshots.at(-1)!;
    expect(afterFirst.current?.origin).toBe('https://b.example');
    expect(afterFirst.pending).toBe(0);

    expect(queue.respond(afterFirst.current!.id, false)).toBe(true);
    expect(answers).toEqual([
      ['a', true],
      ['b', false],
    ]);
    expect(queue.isIdle()).toBe(true);
  });

  it('resolves only the addressed request', () => {
    const { queue, snapshots } = harness();
    const answers: string[] = [];
    queue.request(
      {
        origin: 'https://a.example',
        permission: 'notifications',
        requestingUrl: 'https://a.example/',
      },
      () => answers.push('a')
    );
    queue.request(
      {
        origin: 'https://b.example',
        permission: 'notifications',
        requestingUrl: 'https://b.example/',
      },
      () => answers.push('b')
    );
    expect(queue.respond('permission-missing', true)).toBe(false);
    const snapshot = snapshots.at(-1)!;
    expect(queue.respond(snapshot.current!.id, false)).toBe(true);
    expect(answers).toEqual(['a']);
  });

  it('denies a timed-out request without storing a decision and prompts again next time', () => {
    const store = createMemoryPermissionStore();
    const snapshots: PermissionQueueSnapshot[] = [];
    const queue = new PermissionQueue({ store, emit: (s) => snapshots.push(s), timeoutMs: 1000 });
    const answers: boolean[] = [];
    const input = {
      origin: 'https://a.example',
      permission: 'notifications',
      requestingUrl: 'https://a.example/',
    };
    queue.request(input, (allowed) => answers.push(allowed));
    vi.advanceTimersByTime(1000);
    expect(answers).toEqual([false]);
    expect(store.get(input.origin, input.permission)).toBeUndefined();
    expect(snapshots.at(-1)?.notice).toEqual({
      origin: 'https://a.example',
      permission: 'notifications',
    });

    const again: boolean[] = [];
    queue.request(input, (allowed) => again.push(allowed));
    expect(again).toEqual([]);
    expect(queue.isIdle()).toBe(false);
  });

  it('records user decisions in the store', () => {
    const store = createMemoryPermissionStore();
    const snapshots: PermissionQueueSnapshot[] = [];
    const queue = new PermissionQueue({ store, emit: (s) => snapshots.push(s) });
    queue.request(
      { origin: 'https://a.example', permission: 'media', requestingUrl: 'https://a.example/' },
      () => undefined
    );
    queue.respond(snapshots.at(-1)!.current!.id, true);
    expect(store.get('https://a.example', 'media')).toBe(true);
    expect(store.list()).toHaveLength(1);
  });
});

describe('installSessionPermissionHandlers', () => {
  it('queues unknown permissions and silently answers the allowlist on check', () => {
    let requestHandler:
      | ((
          contents: { getURL(): string },
          permission: string,
          callback: (allowed: boolean) => void,
          details?: { requestingUrl?: string }
        ) => void)
      | null = null;
    let checkHandler: ((contents: unknown, permission: string, origin: string) => boolean) | null =
      null;
    const fakeSession = {
      setPermissionRequestHandler(handler: typeof requestHandler) {
        requestHandler = handler;
      },
      setPermissionCheckHandler(handler: typeof checkHandler) {
        checkHandler = handler;
      },
    } as unknown as Session;

    const snapshots: PermissionQueueSnapshot[] = [];
    const queue = new PermissionQueue({
      store: createMemoryPermissionStore(),
      emit: (snapshot) => snapshots.push(snapshot),
    });
    installSessionPermissionHandlers(fakeSession, queue);

    expect(requestHandler).not.toBeNull();
    expect(checkHandler).not.toBeNull();
    expect(checkHandler!({}, 'fullscreen', 'https://a.example')).toBe(true);
    expect(checkHandler!({}, 'notifications', 'https://a.example')).toBe(false);

    requestHandler!({ getURL: () => 'https://a.example/page' }, 'notifications', () => undefined, {
      requestingUrl: 'https://a.example/embed',
    });
    expect(snapshots.at(-1)?.current).toMatchObject({
      origin: 'https://a.example',
      permission: 'notifications',
      requestingUrl: 'https://a.example/embed',
    });
  });
});

describe('sanitizeSitePermissions', () => {
  it('drops invalid origins, unknown permissions, and non-boolean decisions', () => {
    expect(
      sanitizeSitePermissions([
        { origin: 'https://a.example', permission: 'notifications', allowed: true, decidedAt: 1 },
        {
          origin: 'https://c.example',
          permission: 'persistent-storage',
          allowed: true,
          decidedAt: 2,
        },
        { origin: 'file:///etc/passwd', permission: 'notifications', allowed: true },
        { origin: 'https://a.example', permission: 'made-up', allowed: true },
        { origin: 'https://b.example', permission: 'media', allowed: 'yes' },
        { origin: 'not a url', permission: 'media', allowed: false },
        null,
        'junk',
      ])
    ).toEqual([
      { origin: 'https://a.example', permission: 'notifications', allowed: true, decidedAt: 1 },
      {
        origin: 'https://c.example',
        permission: 'persistent-storage',
        allowed: true,
        decidedAt: 2,
      },
    ]);
  });

  it('dedupes entries and keeps the newest within the cap', () => {
    const raw = Array.from({ length: 260 }, (_, index) => ({
      origin: `https://site-${index}.example`,
      permission: 'notifications',
      allowed: index % 2 === 0,
      decidedAt: index,
    }));
    raw.push({
      origin: 'https://site-0.example',
      permission: 'notifications',
      allowed: true,
      decidedAt: 999,
    });
    const result = sanitizeSitePermissions(raw);
    expect(result).toHaveLength(200);
    expect(result.at(-1)?.decidedAt).toBe(999);
    expect(result.some((entry) => entry.decidedAt <= 60)).toBe(false);
  });
});

describe('permissionOriginOf', () => {
  it('extracts origins and falls back to the raw value', () => {
    expect(permissionOriginOf('https://a.example/path?q=1')).toBe('https://a.example');
    expect(permissionOriginOf('not a url')).toBe('not a url');
  });
});
