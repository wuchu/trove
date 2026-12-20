import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { AgentRunStore } from '../src/agent/run-store';
import { ChatStore } from '../src/copilot/chat-store';

const mainPath = path.resolve(__dirname, '..', 'src', 'main.ts');
const mainSource = fs.readFileSync(mainPath, 'utf8');

/** Body of `function <name>(...) { ... }` via brace matching. */
function functionBody(name: string): string {
  const start = mainSource.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`function ${name} not found in main.ts`);
  const open = mainSource.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < mainSource.length; i += 1) {
    if (mainSource[i] === '{') depth += 1;
    else if (mainSource[i] === '}') {
      depth -= 1;
      if (depth === 0) return mainSource.slice(open, i + 1);
    }
  }
  throw new Error(`unbalanced braces in ${name}`);
}

function willQuitBody(): string {
  const start = mainSource.indexOf("app.on('will-quit'");
  expect(start).not.toBe(-1);
  return functionBodyAt(start);
}

function functionBodyAt(start: number): string {
  const open = mainSource.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < mainSource.length; i += 1) {
    if (mainSource[i] === '{') depth += 1;
    else if (mainSource[i] === '}') {
      depth -= 1;
      if (depth === 0) return mainSource.slice(open, i + 1);
    }
  }
  throw new Error('unbalanced braces');
}

describe('quit publish quiesce (main.ts structure)', () => {
  it('declares a dedicated publishQuiesced flag instead of reusing quitting', () => {
    expect(mainSource).toMatch(/^let publishQuiesced = false;$/m);
  });

  for (const name of ['publishState', 'publishTabs', 'broadcastCopilot', 'broadcastToUi']) {
    it(`guards ${name} before any publish or store read`, () => {
      const body = functionBody(name);
      expect(body).toMatch(/if \([^)]*publishQuiesced[^)]*\) return/);
    });
  }

  it('broadcastToUi skips sends on a destroyed chrome view', () => {
    const body = functionBody('broadcastToUi');
    expect(body).toMatch(/chromeView\.webContents\.isDestroyed\(\)/);
  });

  it('will-quit arms the gate first and nulls chatStore before closing the agent store', () => {
    const body = willQuitBody();
    const flag = body.indexOf('publishQuiesced = true');
    const historyClose = body.indexOf('historyStore?.close()');
    const chatNull = body.indexOf('chatStore = null');
    const storeClose = body.indexOf('agentRunStore?.close()');
    expect(flag).toBeGreaterThan(-1);
    expect(flag).toBeLessThan(historyClose);
    expect(chatNull).toBeGreaterThan(-1);
    expect(chatNull).toBeLessThan(storeClose);
  });
});

describe('quit publish quiesce (behavior)', () => {
  function createStore() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quit-quiesce-'));
    const store = new AgentRunStore({
      databasePath: path.join(dir, 'agent-runs.db'),
      Database,
      now: () => 1_700_000_000_000,
      idFactory: () => `id-1`,
    });
    return store;
  }

  it('reproduces the crash: snapshot after store close throws "database connection is not open"', () => {
    const store = createStore();
    const chatStore = new ChatStore(store);
    chatStore.ensureThread();
    store.close();
    expect(() => chatStore.snapshot()).toThrow(/database connection is not open/);
  });

  it('guarded publish path never queries the closed store once references are released', () => {
    const store = createStore();
    let chatStore: ChatStore | null = new ChatStore(store);
    chatStore.ensureThread();

    const broadcastCopilot = () => {
      if (!chatStore) return 'skipped';
      return chatStore.snapshot();
    };

    // Simulated will-quit ordering: null the reference, then close the store.
    chatStore = null;
    store.close();

    expect(() => broadcastCopilot()).not.toThrow();
    expect(broadcastCopilot()).toBe('skipped');
  });
});
