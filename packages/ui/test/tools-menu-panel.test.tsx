// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolsMenuSnapshot } from '../src/bridge/types';

type Listener = (snapshot: ToolsMenuSnapshot) => void;

const snapshotListeners = new Set<Listener>();
const toolsMenuAction = vi.fn(async () => ({ ok: true }));

const api = {
  onToolsMenuSnapshot: (listener: Listener) => {
    snapshotListeners.add(listener);
    return () => snapshotListeners.delete(listener);
  },
  toolsMenuAction,
};

const snapshot: ToolsMenuSnapshot = {
  anchor: { x: 1823, y: 54, width: 32, height: 32 },
  items: [
    { key: 'find', icon: 'search', label: '页内查找', shortcut: '⌘F' },
    { key: 'zoom-out', icon: 'zoom-out', label: '缩小', shortcut: '⌘−', dividerBefore: true },
    { key: 'zoom-in', icon: 'zoom-in', label: '放大', shortcut: '⌘+' },
    { key: 'zoom-reset', icon: 'reset', label: '重置缩放 (100%)', shortcut: '⌘0' },
  ],
};

let ToolsMenuPanel: typeof import('../src/tools-menu/ToolsMenuPanel').ToolsMenuPanel;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function emit(value: ToolsMenuSnapshot) {
  act(() => {
    for (const listener of snapshotListeners) listener(value);
  });
}

async function renderPanel() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<ToolsMenuPanel />);
  });
  await flush();
}

function rows(): HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>('.tools-menu-row')];
}

beforeAll(async () => {
  (window as unknown as { desktop: unknown }).desktop = api;
  ToolsMenuPanel = (await import('../src/tools-menu/ToolsMenuPanel')).ToolsMenuPanel;
});

beforeEach(() => {
  toolsMenuAction.mockClear();
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  snapshotListeners.clear();
});

describe('ToolsMenuPanel', () => {
  it('renders nothing until a snapshot arrives', async () => {
    await renderPanel();
    expect(document.querySelector('.tools-menu-panel')).toBeNull();
  });

  it('renders snapshot items in order with dividers and shortcuts', async () => {
    await renderPanel();
    emit(snapshot);
    const labels = rows().map((row) => row.querySelector('.tools-menu-label')?.textContent);
    expect(labels).toEqual(['页内查找', '缩小', '放大', '重置缩放 (100%)']);
    expect(document.querySelectorAll('.tools-menu-divider')).toHaveLength(1);
    expect(rows()[0].querySelector('.tools-menu-shortcut')?.textContent).toBe('⌘F');
  });

  it('shows the check icon and aria state for checked items', async () => {
    await renderPanel();
    emit({
      ...snapshot,
      items: snapshot.items.map((item) =>
        item.key === 'find' ? { ...item, checked: true } : item
      ),
    });
    const find = rows()[0];
    expect(find.getAttribute('aria-checked')).toBe('true');
    expect(find.querySelector('.anticon-check')).not.toBeNull();
  });

  it('marks disabled items and ignores their clicks', async () => {
    await renderPanel();
    emit({
      ...snapshot,
      items: snapshot.items.map((item) =>
        item.key === 'zoom-in' ? { ...item, disabled: true } : item
      ),
    });
    const zoomIn = rows()[2];
    expect(zoomIn.disabled).toBe(true);
    await act(async () => {
      zoomIn.click();
    });
    expect(toolsMenuAction).not.toHaveBeenCalled();
  });

  it('reports select actions for enabled items', async () => {
    await renderPanel();
    emit(snapshot);
    await act(async () => {
      rows()[0].click();
    });
    expect(toolsMenuAction).toHaveBeenCalledWith({ type: 'select', key: 'find' });
  });

  it('reports close on Escape', async () => {
    await renderPanel();
    emit(snapshot);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(toolsMenuAction).toHaveBeenCalledWith({ type: 'close' });
  });
});
