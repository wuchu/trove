// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearFaviconMemory } from '../src/shell/TabStrip';
import { makeTab } from './tab-state-fixture';

let TabStrip: typeof import('../src/shell/TabStrip').TabStrip;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

const tabFavicon = vi.fn();
const tabSetMuted = vi.fn();
const tabActivate = vi.fn();

function installDesktop() {
  (window as unknown as { desktop: unknown }).desktop = { tabFavicon, tabSetMuted, tabActivate };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function render(
  input: ReturnType<typeof makeTab> | ReturnType<typeof makeTab>[],
  handlers: {
    onActivate?: (tabId: string, focus?: boolean) => void;
    onMute?: (tabId: string, muted: boolean) => void;
    onContextMenu?: (tabId: string, x: number, y: number) => void;
  } = {}
) {
  const tabs = Array.isArray(input) ? input : [input];
  if (root) {
    act(() => root!.unmount());
    root = null;
    host?.remove();
    host = null;
  }
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <TabStrip
        tabs={tabs}
        onActivate={handlers.onActivate ?? (() => undefined)}
        onClose={() => undefined}
        onMute={handlers.onMute ?? (() => undefined)}
        onCreate={() => undefined}
        onContextMenu={handlers.onContextMenu ?? (() => undefined)}
      />
    );
  });
  await flush();
}

function identity(): Element | null {
  return host?.querySelector('.tab-identity') ?? null;
}

beforeAll(async () => {
  installDesktop();
  // jsdom has no layout engine, so scrolling into view is a no-op stub.
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => undefined;
  }
  ({ TabStrip } = await import('../src/shell/TabStrip'));
});

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  clearFaviconMemory();
  tabFavicon.mockReset();
  tabFavicon.mockResolvedValue({ ok: true, dataUrl: null });
  tabSetMuted.mockReset();
  tabSetMuted.mockResolvedValue({ ok: true });
  tabActivate.mockReset();
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  host?.remove();
  host = null;
  document.body.innerHTML = '';
});

describe('TabStrip identity slot', () => {
  it('renders the resolved favicon and asks the main process for it once', async () => {
    tabFavicon.mockResolvedValue({ ok: true, dataUrl: 'data:image/png;base64,AAAA' });
    await render(makeTab({ faviconUrl: 'https://example.com/favicon.ico' }));

    const icon = host?.querySelector('img.tab-favicon');
    expect(icon?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(tabFavicon).toHaveBeenCalledTimes(1);
    expect(tabFavicon).toHaveBeenCalledWith('https://example.com/favicon.ico');
  });

  it('derives a domain tile when no favicon is available', async () => {
    await render(makeTab({ url: 'https://mozilla.org/' }));

    const tile = host?.querySelector('.tab-tile');
    expect(tile).toBeTruthy();
    expect(tile?.textContent).toBe('M');
    expect(tile?.getAttribute('style')).toContain('--tab-tile-hue');
  });

  it('shows the loading spinner while a tab loads', async () => {
    await render(makeTab({ loading: true }));
    expect(identity()?.classList.contains('is-loading')).toBe(true);
  });

  it('warns for an insecure page that has no other state', async () => {
    await render(makeTab({ url: 'http://example.com/', secure: false }));
    expect(identity()?.classList.contains('is-insecure')).toBe(true);
  });

  it('prioritises the error marker over loading and security', async () => {
    await render(makeTab({ loading: true, secure: false, error: 'net::ERR_FAILED' }));
    const slot = identity();
    expect(slot?.classList.contains('is-error')).toBe(true);
    expect(slot?.classList.contains('is-loading')).toBe(false);
  });

  it('falls back to the application tile for the start page', async () => {
    await render(makeTab({ url: 'about:blank', faviconUrl: null }));
    expect(host?.querySelector('.tab-tile-app')).toBeTruthy();
    expect(tabFavicon).not.toHaveBeenCalled();
  });
});

describe('TabStrip audio control', () => {
  it('shows the control only when the tab is audible or muted', async () => {
    await render(makeTab());
    expect(host?.querySelector('.tab-audio')).toBeNull();

    await render(makeTab({ audible: true }));
    expect(host?.querySelector('.tab-audio')).toBeTruthy();
    expect(host?.querySelector('.tab-audio.is-muted')).toBeNull();

    await render(makeTab({ muted: true }));
    expect(host?.querySelector('.tab-audio.is-muted')).toBeTruthy();
  });

  it('mutes a background tab without activating it', async () => {
    await render(makeTab({ active: false, audible: true }), {
      onActivate: tabActivate,
      onMute: (tabId, muted) => void tabSetMuted(tabId, muted),
    });

    const control = host?.querySelector<HTMLButtonElement>('.tab-audio');
    await act(async () => {
      control?.click();
    });

    expect(tabSetMuted).toHaveBeenCalledWith('tab-1', true);
    expect(tabActivate).not.toHaveBeenCalled();
  });

  it('unmutes a muted tab', async () => {
    const onMute = vi.fn();
    await render(makeTab({ muted: true }), { onMute });

    const control = host?.querySelector<HTMLButtonElement>('.tab-audio');
    await act(async () => {
      control?.click();
    });

    expect(onMute).toHaveBeenCalledWith('tab-1', false);
  });
});

function tabElement(tabId: string): HTMLElement {
  const element = host?.querySelector<HTMLElement>(`[data-tab-id="${tabId}"]`);
  if (!element) throw new Error(`missing tab ${tabId}`);
  return element;
}

function press(element: HTMLElement, init: KeyboardEventInit): void {
  act(() => {
    element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
  });
}

describe('TabStrip keyboard traversal', () => {
  const strip = [
    makeTab({ id: 'tab-a', active: true }),
    makeTab({ id: 'tab-b' }),
    makeTab({ id: 'tab-c' }),
  ];

  it('keeps focus in the strip while arrows move activation', async () => {
    const onActivate = vi.fn();
    await render(strip, { onActivate });

    const first = tabElement('tab-a');
    first.focus();
    press(first, { key: 'ArrowRight' });

    expect(onActivate).toHaveBeenCalledWith('tab-b', false);
    expect(document.activeElement?.getAttribute('data-tab-id')).toBe('tab-b');
  });

  it('stops at both ends instead of wrapping', async () => {
    const onActivate = vi.fn();
    await render(strip, { onActivate });

    press(tabElement('tab-a'), { key: 'ArrowLeft' });
    expect(onActivate).not.toHaveBeenCalled();

    press(tabElement('tab-a'), { key: 'End' });
    expect(onActivate).toHaveBeenLastCalledWith('tab-c', false);

    await render(
      strip.map((tab) => makeTab({ ...tab, active: tab.id === 'tab-c' })),
      { onActivate }
    );
    press(tabElement('tab-c'), { key: 'ArrowRight' });
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('opens the tab menu from the keyboard', async () => {
    const onContextMenu = vi.fn();
    await render(strip, { onContextMenu });

    const middle = tabElement('tab-b');
    middle.focus();
    press(middle, { key: 'F10', shiftKey: true });
    expect(onContextMenu).toHaveBeenCalledWith('tab-b', expect.any(Number), expect.any(Number));
  });
});

describe('TabStrip context menu', () => {
  it('opens for a background tab without activating it', async () => {
    const onActivate = vi.fn();
    const onContextMenu = vi.fn();
    await render(stripForMenu(), { onActivate, onContextMenu });

    const background = tabElement('tab-b');
    act(() => {
      background.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, clientX: 140, clientY: 22 })
      );
    });

    expect(onContextMenu).toHaveBeenCalledWith('tab-b', 140, 22);
    expect(onActivate).not.toHaveBeenCalled();
  });
});

function stripForMenu() {
  return [makeTab({ id: 'tab-a', active: true }), makeTab({ id: 'tab-b' })];
}
