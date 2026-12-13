import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, WebContents } from 'electron';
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
}

function harness(tabIdFor?: (contents: WebContents) => string | null): Harness {
  const store = createMemoryPermissionStore();
  const snapshots: PermissionQueueSnapshot[] = [];
  const queue = new PermissionQueue({
    store,
    emit: (snapshot) => snapshots.push(snapshot),
    tabIdFor,
  });
  return { queue, snapshots };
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

  it('keeps concurrent requests in FIFO order with their tab attribution', () => {
    const { queue, snapshots } = harness();
    const answers: Array<[string, boolean]> = [];
    queue.request(
      {
        origin: 'https://a.example',
        permission: 'notifications',
        requestingUrl: 'https://a.example/',
        tabId: 'tab-a',
      },
      (allowed) => answers.push(['a', allowed])
    );
    queue.request(
      {
        origin: 'https://b.example',
        permission: 'notifications',
        requestingUrl: 'https://b.example/',
        tabId: 'tab-b',
      },
      (allowed) => answers.push(['b', allowed])
    );

    const last = snapshots.at(-1)!;
    expect(last.requests.map((request) => [request.origin, request.tabId])).toEqual([
      ['https://a.example', 'tab-a'],
      ['https://b.example', 'tab-b'],
    ]);

    expect(queue.respond(last.requests[0].id, true)).toBe(true);
    expect(answers).toEqual([['a', true]]);
    expect(snapshots.at(-1)?.requests).toHaveLength(1);

    expect(queue.respond(snapshots.at(-1)!.requests[0].id, false)).toBe(true);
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
        tabId: 'tab-a',
      },
      () => answers.push('a')
    );
    queue.request(
      {
        origin: 'https://b.example',
        permission: 'notifications',
        requestingUrl: 'https://b.example/',
        tabId: 'tab-a',
      },
      () => answers.push('b')
    );
    expect(queue.respond('permission-missing', true)).toBe(false);
    const snapshot = snapshots.at(-1)!;
    expect(queue.respond(snapshot.requests[0].id, false)).toBe(true);
    expect(answers).toEqual(['a']);
  });

  it('does not resolve pending requests as time passes', () => {
    const store = createMemoryPermissionStore();
    const queue = new PermissionQueue({ store, emit: () => undefined });
    const answers: boolean[] = [];
    const input = {
      origin: 'https://a.example',
      permission: 'notifications',
      requestingUrl: 'https://a.example/',
      tabId: 'tab-a',
    };
    queue.request(input, (allowed) => answers.push(allowed));
    vi.advanceTimersByTime(10 * 60_000);
    expect(answers).toEqual([]);
    expect(queue.isIdle()).toBe(false);
    expect(store.get(input.origin, input.permission)).toBeUndefined();

    queue.request(input, (allowed) => answers.push(allowed));
    expect(queue.snapshot().requests).toHaveLength(2);
  });

  it('resolves a tab as denied without storing decisions', () => {
    const store = createMemoryPermissionStore();
    const snapshots: PermissionQueueSnapshot[] = [];
    const queue = new PermissionQueue({ store, emit: (s) => snapshots.push(s) });
    const answers: Array<[string, boolean]> = [];
    queue.request(
      {
        origin: 'https://a.example',
        permission: 'media',
        requestingUrl: 'https://a.example/',
        tabId: 'tab-a',
      },
      (allowed) => answers.push(['a', allowed])
    );
    queue.request(
      {
        origin: 'https://b.example',
        permission: 'media',
        requestingUrl: 'https://b.example/',
        tabId: 'tab-b',
      },
      (allowed) => answers.push(['b', allowed])
    );

    expect(queue.resolveTab('tab-a')).toBe(1);
    expect(answers).toEqual([['a', false]]);
    expect(store.get('https://a.example', 'media')).toBeUndefined();
    expect(snapshots.at(-1)?.requests.map((request) => request.tabId)).toEqual(['tab-b']);
    expect(queue.resolveTab('tab-missing')).toBe(0);
  });

  it('denies every pending request on dispose', () => {
    const { queue } = harness();
    const answers: boolean[] = [];
    queue.request(
      {
        origin: 'https://a.example',
        permission: 'media',
        requestingUrl: 'https://a.example/',
        tabId: 'tab-a',
      },
      (allowed) => answers.push(allowed)
    );
    queue.dispose();
    expect(answers).toEqual([false]);
    expect(queue.isIdle()).toBe(true);
  });

  it('records user decisions in the store', () => {
    const store = createMemoryPermissionStore();
    const snapshots: PermissionQueueSnapshot[] = [];
    const queue = new PermissionQueue({ store, emit: (s) => snapshots.push(s) });
    queue.request(
      {
        origin: 'https://a.example',
        permission: 'media',
        requestingUrl: 'https://a.example/',
        tabId: 'tab-a',
      },
      () => undefined
    );
    queue.respond(snapshots.at(-1)!.requests[0].id, true);
    expect(store.get('https://a.example', 'media')).toBe(true);
    expect(store.list()).toHaveLength(1);
  });
});

describe('installSessionPermissionHandlers', () => {
  function register(queue: PermissionQueue) {
    let requestHandler:
      | ((
          contents: { id: number; getURL(): string },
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
    installSessionPermissionHandlers(fakeSession, queue);
    return { requestHandler: requestHandler!, checkHandler: checkHandler! };
  }

  it('queues unknown permissions and silently answers the allowlist on check', () => {
    const snapshots: PermissionQueueSnapshot[] = [];
    const queue = new PermissionQueue({
      store: createMemoryPermissionStore(),
      emit: (snapshot) => snapshots.push(snapshot),
    });
    const { requestHandler, checkHandler } = register(queue);

    expect(checkHandler({}, 'fullscreen', 'https://a.example')).toBe(true);
    expect(checkHandler({}, 'notifications', 'https://a.example')).toBe(false);

    requestHandler(
      { id: 7, getURL: () => 'https://a.example/page' },
      'notifications',
      () => undefined,
      { requestingUrl: 'https://a.example/embed' }
    );
    expect(snapshots.at(-1)?.requests[0]).toMatchObject({
      origin: 'https://a.example',
      permission: 'notifications',
      requestingUrl: 'https://a.example/embed',
      tabId: null,
    });
  });

  it('attributes requests through the tab resolver', () => {
    const snapshots: PermissionQueueSnapshot[] = [];
    const contents = { id: 42, getURL: () => 'https://a.example/page' };
    const queue = new PermissionQueue({
      store: createMemoryPermissionStore(),
      emit: (snapshot) => snapshots.push(snapshot),
      tabIdFor: (candidate) => (candidate.id === 42 ? 'tab-42' : null),
    });
    const { requestHandler } = register(queue);

    requestHandler(contents, 'media', () => undefined);
    expect(snapshots.at(-1)?.requests[0]?.tabId).toBe('tab-42');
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
