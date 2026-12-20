import { app, utilityProcess } from 'electron';
import type { UtilityProcess } from 'electron';
import path from 'node:path';
import type { DataProfile } from 'vfs';
import { ingestBackendLine } from '../diagnostics/crash-log';
import { redactEvent, redactText } from '../diagnostics/redact';
import { verifyBackendProfile } from '../profile';
import { BackendClient } from './backend-client';
import { buildBackendSpawnEnv } from './env';
import type { BackendClientState, BackendEvent, BackendInfo, BackendState } from './types';

const MAX_RESTART_ATTEMPTS = 3;
const HEALTH_POLL_INTERVAL_MS = 5_000;
const HEALTH_FAILURE_THRESHOLD = 2;
const KILL_WAIT_TIMEOUT_MS = 3_000;
const AWAITING_MANUAL_RESTART_ERROR = 'backend responsive, awaiting manual restart';

interface BackendManagerOptions {
  wsPort: number;
  httpPort: number;
  profile: DataProfile;
  dataHomePath: string;
  allowRealData?: boolean;
  healthIntervalMs?: number;
  onState?: (state: BackendState) => void;
  onEvent?: (event: BackendEvent) => void;
}

export class BackendManager {
  readonly client: BackendClient;

  private readonly wsPort: number;
  private readonly httpPort: number;
  private readonly profile: DataProfile;
  private readonly dataHomePath: string;
  private readonly allowRealData: boolean;
  private readonly healthIntervalMs: number;
  private readonly onState?: (state: BackendState) => void;
  private readonly onEvent?: (event: BackendEvent) => void;

  private child: UtilityProcess | null = null;
  private state: BackendState;
  private stopped = true;
  private restartAttempts = 0;
  private terminal = false;
  private replacing = false;
  private healthFailures = 0;
  private restartTimer: NodeJS.Timeout | null = null;
  private healthTimer: NodeJS.Timeout | null = null;
  private logBuffers: Record<'out' | 'err', string> = { out: '', err: '' };

  constructor(options: BackendManagerOptions) {
    this.wsPort = options.wsPort;
    this.httpPort = options.httpPort;
    this.profile = options.profile;
    this.dataHomePath = options.dataHomePath;
    this.allowRealData = options.allowRealData ?? false;
    this.healthIntervalMs = options.healthIntervalMs ?? HEALTH_POLL_INTERVAL_MS;
    this.onState = options.onState;
    this.onEvent = options.onEvent;

    const wsUrl = `ws://localhost:${this.wsPort}`;
    const httpBaseUrl = `http://localhost:${this.httpPort}`;
    this.client = new BackendClient({ wsUrl, httpBaseUrl, profile: options.profile });
    this.state = {
      status: 'stopped',
      wsUrl,
      httpBaseUrl,
      profile: options.profile,
      dataHomePath: options.dataHomePath,
      restarts: 0,
    };

    this.client.onState((state) => this.handleClientState(state));
    this.client.onEvent((event) => this.handleBackendEvent(event));
  }

  getState(): BackendState {
    return { ...this.state };
  }

  getInfo(): BackendInfo {
    return {
      wsUrl: this.state.wsUrl,
      httpBaseUrl: this.state.httpBaseUrl,
      profile: this.state.profile,
      dataHomePath: this.state.dataHomePath,
      workspacePath: this.state.workspacePath,
    };
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.terminal = false;
    this.healthFailures = 0;
    void this.runReplacement();
    this.client.connect();
    this.startHealthPolling();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.clearTimers();
    this.client.disconnect();

    const child = this.child;
    if (child) {
      await this.killAndWait(child);
      if (this.child === child) this.child = null;
    }

    this.flushLogs();
    this.updateState({ status: 'stopped', pid: undefined, error: undefined });
  }

  /**
   * Manual or banner restart. Concurrent clicks are no-ops while a
   * replacement is in flight (D4); the caller still observes the current
   * state via `getState()`.
   */
  async restart(): Promise<void> {
    this.restartAttempts = 0;
    this.terminal = false;
    this.healthFailures = 0;
    if (this.replacing) return;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    await this.runReplacement();
  }

  /**
   * The single path that may produce a new backend child (D4): terminate the
   * tracked child and wait for its exit (D5), refuse to spawn while an
   * untracked process still answers the health port (D3), then fork. All
   * awaits re-check `stopped` so shutdown mid-replacement never spawns.
   */
  private async runReplacement(): Promise<void> {
    if (this.stopped || this.terminal || this.replacing) return;
    this.replacing = true;
    try {
      const old = this.child;
      if (old) {
        const exited = await this.killAndWait(old);
        if (!exited) return;
        if (this.stopped || this.terminal) return;
      }
      if (await this.staleListenerAlive()) {
        this.updateState({
          status: 'unavailable',
          pid: undefined,
          error: `stale backend listener on port ${this.httpPort}`,
        });
        return;
      }
      this.spawn();
      this.client.connect();
    } finally {
      this.replacing = false;
    }
  }

  /** Kills the child and resolves true once it exits; false after the bound. */
  private killAndWait(child: UtilityProcess): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (exited: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(exited);
      };
      const timer = setTimeout(() => finish(false), KILL_WAIT_TIMEOUT_MS);
      child.once('exit', () => finish(true));
      child.kill();
    });
  }

  /**
   * True when something other than the tracked child answers the backend
   * health endpoint — an orphaned listener from a lost child reference. A
   * connect failure means the port is free and is not treated as stale.
   */
  private async staleListenerAlive(): Promise<boolean> {
    if (this.child) return false;
    const health = await this.client.health();
    return health.ok;
  }

  private spawn(): void {
    try {
      const backendEntry = app.isPackaged
        ? path.join(process.resourcesPath, 'backend', 'dist', 'index.js')
        : require.resolve('app');
      const sqliteModule = require.resolve('better-sqlite3-electron');
      const packagedNodePath = app.isPackaged
        ? path.join(process.resourcesPath, 'backend', 'deps')
        : undefined;

      this.updateState({ status: 'starting', pid: undefined, error: undefined });

      const child = utilityProcess.fork(backendEntry, [], {
        env: buildBackendSpawnEnv({
          profile: this.profile,
          dataHomePath: this.dataHomePath,
          wsPort: this.wsPort,
          httpPort: this.httpPort,
          sqliteModule,
          nodePath: packagedNodePath,
          allowRealData: this.allowRealData,
        }),
        stdio: 'pipe',
        serviceName: 'capture-backend',
      });

      this.child = child;
      child.stdout?.on('data', (chunk: Buffer) => this.log('out', chunk));
      child.stderr?.on('data', (chunk: Buffer) => this.log('err', chunk));
      // D5: the child reference is only ever dropped in its own exit handler.
      child.once('exit', (code) => this.handleExit(code, child));
    } catch (error) {
      this.updateState({ status: 'unavailable', error: String(error) });
      this.scheduleRestart();
    }
  }

  private handleExit(code: number, source: UtilityProcess): void {
    if (this.child !== source) return;
    this.child = null;
    this.flushLogs();
    if (this.stopped) return;
    this.updateState({
      status: 'unavailable',
      pid: undefined,
      error: `backend exited (${code})`,
    });
    // While `runReplacement` is driving the kill, it owns the next spawn.
    if (!this.replacing) this.scheduleRestart();
  }

  private scheduleRestart(): void {
    if (this.stopped || this.terminal || this.restartTimer) return;
    if (this.restartAttempts >= MAX_RESTART_ATTEMPTS) {
      this.updateState({
        status: 'unavailable',
        error:
          this.state.status === 'unavailable'
            ? (this.state.error ?? 'backend restart limit reached')
            : 'backend restart limit reached',
      });
      return;
    }

    const delayMs = Math.min(1_000 * 2 ** this.restartAttempts, 8_000);
    this.restartAttempts += 1;
    this.updateState({ status: 'restarting', restarts: this.restartAttempts });

    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      void this.runReplacement();
    }, delayMs);
  }

  private handleClientState(state: BackendClientState): void {
    if (state === 'connected') {
      if (!this.child && !this.terminal) {
        // A socket answered that we did not spawn — the orphan listener the
        // health probe guards against. Never report it as our backend.
        this.client.disconnect();
        this.updateState({
          status: 'unavailable',
          pid: undefined,
          error: `stale backend listener on port ${this.httpPort}`,
        });
        return;
      }
      this.restartAttempts = 0;
      this.healthFailures = 0;
      this.updateState({
        status: 'running',
        pid: this.child?.pid,
        error: undefined,
      });
      return;
    }

    if (state === 'disconnected' && !this.stopped && this.state.status === 'running') {
      this.updateState({ status: 'unavailable', error: 'backend connection lost' });
    }
  }

  private handleBackendEvent(event: BackendEvent): void {
    if (event.event === 'vfs:connected') {
      const data = event.data as { workspacePath?: unknown; profile?: unknown } | undefined;
      if (typeof data?.workspacePath === 'string') {
        this.updateState({ workspacePath: data.workspacePath });
      }

      const mismatch = verifyBackendProfile(this.profile, data?.profile);
      if (mismatch) {
        this.terminal = true;
        this.updateState({ status: 'unavailable', error: mismatch, pid: undefined });
        this.client.disconnect();
        const child = this.child;
        this.child = null;
        child?.kill();
        this.onEvent?.(redactEvent(event));
        return;
      }
    }
    this.onEvent?.(redactEvent(event));
  }

  private startHealthPolling(): void {
    if (this.healthTimer) return;
    this.healthTimer = setInterval(() => {
      if (this.stopped) return;
      void this.client.health().then((health) => this.handleHealth(health.ok));
    }, this.healthIntervalMs);
  }

  /**
   * D1/D2: the poll is supervised in both directions. While `running`,
   * consecutive failures (debounced against single blips) enter the bounded
   * restart flow. While degraded with a live child, a healthy response is
   * the recovery signal; with the budget exhausted, a healthy response
   * makes the manual-restart action meaningful.
   */
  private handleHealth(ok: boolean): void {
    if (this.stopped || this.replacing) return;

    if (ok) {
      this.healthFailures = 0;
      if (this.state.status === 'running') return;
      if (this.child) {
        // Child tracked and answering: restore running even if the socket
        // survived the blip and will not re-emit a connected event.
        if (this.client.isConnected()) {
          this.handleClientState('connected');
        } else {
          this.client.connect();
        }
      } else if (this.restartAttempts >= MAX_RESTART_ATTEMPTS || this.terminal) {
        this.updateState({
          status: 'unavailable',
          error: AWAITING_MANUAL_RESTART_ERROR,
        });
      }
      return;
    }

    if (this.state.status !== 'running') return;
    this.healthFailures += 1;
    if (this.healthFailures < HEALTH_FAILURE_THRESHOLD) return;
    this.healthFailures = 0;
    this.updateState({
      status: 'unavailable',
      error: 'backend health check failed',
    });
    this.scheduleRestart();
  }

  private clearTimers(): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = null;
    }
  }

  /**
   * Echo a piped backend line and persist it through the main-process
   * crash-log sink. Backend entries emit `TROVE_CRASH {json}` lines instead
   * of writing files themselves; the sink records those (plus ordinary
   * stderr) redacted — see `diagnostics/crash-log.ts` and the contract in
   * `vfs/src/crash-report.ts`.
   */
  private log(stream: 'out' | 'err', chunk: Buffer): void {
    const next = this.logBuffers[stream] + chunk.toString();
    const lines = next.split('\n');
    this.logBuffers[stream] = lines.pop() ?? '';

    for (const line of lines) {
      if (!line.trim()) continue;
      console.log(`[backend:${stream}] ${redactText(line)}`);
      ingestBackendLine(stream, line);
    }
  }

  private flushLogs(): void {
    for (const stream of ['out' as const, 'err' as const]) {
      const line = this.logBuffers[stream];
      this.logBuffers[stream] = '';
      if (!line.trim()) continue;
      console.log(`[backend:${stream}] ${redactText(line)}`);
      ingestBackendLine(stream, line);
    }
  }

  private updateState(patch: Partial<BackendState>): void {
    this.state = { ...this.state, ...patch };
    this.onState?.({ ...this.state });
  }
}
