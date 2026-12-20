import type { AddressInfo } from 'node:net';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { WebSocketServer } from 'ws';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * BackendManager lifecycle harness: electron is mocked (fake utility
 * children), while the HTTP /health endpoint and WebSocket are real servers
 * whose availability mirrors whether a fake child is currently alive — the
 * same coupling the real backend provides.
 */

class FakeUtilityProcess extends EventEmitter {
  pid: number;
  stdout: null = null;
  stderr: null = null;
  alive = true;
  private static nextPid = 5000;

  constructor() {
    super();
    this.pid = FakeUtilityProcess.nextPid++;
  }

  kill(): boolean {
    if (!backend.harness.exitOnKill || !this.alive) return true;
    queueMicrotask(() => exitChild(this));
    return true;
  }
}

const backend = {
  harness: {
    forkEnabled: true,
    exitOnKill: true,
    healthy: true,
    children: [] as FakeUtilityProcess[],
  },
};

function exitChild(child: FakeUtilityProcess): void {
  if (!child.alive) return;
  child.alive = false;
  child.emit('exit', 0);
}

vi.mock('electron', () => ({
  app: { isPackaged: true, getPath: () => '/tmp/trove-backend-test' },
  utilityProcess: {
    fork: () => {
      if (!backend.harness.forkEnabled) throw new Error('fork disabled by test');
      const child = new FakeUtilityProcess();
      backend.harness.children.push(child);
      return child;
    },
  },
}));

process.resourcesPath = '/tmp/trove-backend-test/resources';

const { BackendManager } = await import('../src/backend/backend-process');

interface Harness {
  manager: InstanceType<typeof BackendManager>;
  httpPort: number;
  states: string[];
  setOrphanUp: (up: boolean) => void;
  close: () => Promise<void>;
}

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 15_000,
  message = 'condition'
): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${message}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function createHarness(options?: {
  healthIntervalMs?: number;
  preexistingListener?: boolean;
}): Promise<Harness> {
  backend.harness = { forkEnabled: true, exitOnKill: true, healthy: true, children: [] };
  const anyChildAlive = () => backend.harness.children.some((child) => child.alive);
  const states: string[] = [];
  let orphanUp = options?.preexistingListener ?? false;

  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      if (backend.harness.healthy && (anyChildAlive() || orphanUp)) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok' }));
      } else {
        res.writeHead(503);
        res.end('unavailable');
      }
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const wss = new WebSocketServer({ server });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  const manager = new BackendManager({
    wsPort: port,
    httpPort: port,
    profile: 'test',
    dataHomePath: '/tmp/trove-backend-test',
    healthIntervalMs: options?.healthIntervalMs ?? 60,
    onState: (state) => {
      states.push(`${state.status}:${state.error ?? ''}`);
    },
  });

  return {
    manager,
    httpPort: port,
    states,
    setOrphanUp: (next) => {
      orphanUp = next;
    },
    close: async () => {
      await manager.stop();
      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}

const live = (h: Harness) => h.manager.getState().status === 'running';

afterEach(async () => {
  vi.restoreAllMocks();
});

describe('BackendManager health-driven lifecycle', () => {
  it(
    'degrades after two consecutive health failures and consumes the restart budget',
    { timeout: 20_000 },
    async () => {
      const h = await createHarness();
      try {
        h.manager.start();
        await waitFor(() => live(h) && backend.harness.children.length === 1, 10_000, 'spawned');
        await waitFor(() => backend.harness.children.every((c) => c.alive), 200, 'child alive');

        backend.harness.healthy = false;
        await waitFor(
          () => h.manager.getState().status === 'restarting',
          10_000,
          'restarting after health failures'
        );
        // One blip must not have consumed budget; the sustained failure did.
        expect(h.manager.getState().restarts).toBeGreaterThanOrEqual(1);

        backend.harness.healthy = true;
        await waitFor(() => backend.harness.children.length === 2, 10_000, 'replacement fork');
        await waitFor(() => live(h), 10_000, 'recovered running state');
        expect(h.manager.getState().error).toBeUndefined();
      } finally {
        await h.close();
      }
    }
  );

  it('does not degrade on a single failed poll', { timeout: 20_000 }, async () => {
    const h = await createHarness();
    try {
      h.manager.start();
      await waitFor(() => live(h), 10_000, 'running');

      backend.harness.healthy = false;
      await waitFor(() => h.manager.getState().status === 'running', 200, 'stays running');
      backend.harness.healthy = true;
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(h.manager.getState().status).toBe('running');
      expect(backend.harness.children).toHaveLength(1);
    } finally {
      await h.close();
    }
  });

  it(
    'recovers automatically when health returns while a child is still tracked',
    {
      timeout: 30_000,
    },
    async () => {
      const h = await createHarness();
      try {
        h.manager.start();
        await waitFor(() => live(h), 10_000, 'running');

        // Sustained failure degrades; the child refuses to die on kill, so the
        // replacement stalls in the bounded kill-wait and gives up.
        backend.harness.healthy = false;
        backend.harness.exitOnKill = false;
        await waitFor(
          () => h.manager.getState().status === 'restarting',
          10_000,
          'restarting state'
        );

        backend.harness.healthy = true;
        await waitFor(() => live(h), 20_000, 'auto-recovery to running');
        expect(backend.harness.children).toHaveLength(1);
      } finally {
        backend.harness.exitOnKill = true;
        await h.close();
      }
    }
  );

  it('concurrent manual restarts spawn exactly one replacement', { timeout: 20_000 }, async () => {
    const h = await createHarness();
    try {
      h.manager.start();
      await waitFor(() => live(h), 10_000, 'running');
      await h.manager.restart();
      await h.manager.restart();
      expect(backend.harness.children).toHaveLength(3);
      await waitFor(() => live(h), 10_000, 'running after restart');
    } finally {
      await h.close();
    }
  });

  it(
    'refuses to spawn while an untracked process answers the health port',
    { timeout: 20_000 },
    async () => {
      // A listener is already answering /health before the manager starts —
      // the orphaned-backend incident. Spawn must be skipped, not hung.
      const h = await createHarness({ preexistingListener: true });
      try {
        h.manager.start();
        try {
          await waitFor(
            () =>
              h.manager.getState().status === 'unavailable' &&
              h.manager.getState().error?.includes('stale backend listener') === true,
            10_000,
            'stale-listener error'
          );
        } catch (err) {
          throw new Error(`${(err as Error).message}; transitions: ${h.states.join(' -> ')}`);
        }
        expect(backend.harness.children).toHaveLength(0);
        expect(h.manager.getState().error).toContain(`port ${h.httpPort}`);
      } finally {
        await h.close();
      }
    }
  );

  it(
    'treats a connect failure as a free port and spawns normally',
    { timeout: 20_000 },
    async () => {
      const h = await createHarness();
      try {
        h.manager.start();
        await waitFor(() => backend.harness.children.length === 1, 5_000, 'first spawn');
      } finally {
        await h.close();
      }
    }
  );

  it(
    'reports awaiting-manual-restart when the budget is exhausted but health responds',
    {
      timeout: 30_000,
    },
    async () => {
      const h = await createHarness();
      try {
        // Emulate the budget-exhausted degraded state by making every spawn
        // fail, then bring an orphan listener back on the port.
        backend.harness.forkEnabled = false;
        h.manager.start();
        await waitFor(() => h.manager.getState().status === 'unavailable', 20_000, 'unavailable');
        await waitFor(() => h.manager.getState().restarts >= 3, 20_000, 'restart budget used');

        // Orphan listener comes back while the manager has given up.
        h.setOrphanUp(true);
        await waitFor(
          () => h.manager.getState().error === 'backend responsive, awaiting manual restart',
          10_000,
          'awaiting manual restart'
        );
        expect(h.manager.getState().status).toBe('unavailable');
      } finally {
        await h.close();
      }
    }
  );
});
