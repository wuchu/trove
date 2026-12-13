// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SitePermissionDecision } from '../src/bridge/types';

const decisions: SitePermissionDecision[] = [
  { origin: 'https://a.example', permission: 'notifications', allowed: true, decidedAt: 2 },
  { origin: 'https://b.example', permission: 'media', allowed: false, decidedAt: 1 },
];

const list = vi.fn(async () => ({ ok: true, decisions }));
const revoke = vi.fn(async (origin: string) => ({
  ok: true,
  decisions: decisions.filter((entry) => entry.origin !== origin),
}));
const clear = vi.fn(async () => ({ ok: true, decisions: [] }));

let SitePermissionsCard: typeof import('../src/sections/settings/SitePermissionsCard').SitePermissionsCard;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function renderCard() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<SitePermissionsCard />);
  });
  await flush();
}

function text(): string {
  return host?.textContent ?? '';
}

function clickButton(label: string, index = 0) {
  const normalized = label.replace(/\s+/g, '');
  const matches = [...document.querySelectorAll('button')].filter((candidate) =>
    (candidate.textContent ?? '').replace(/\s+/g, '').includes(normalized)
  );
  expect(matches.length).toBeGreaterThan(index);
  act(() => {
    matches[index].click();
  });
}

beforeAll(async () => {
  window.matchMedia =
    window.matchMedia ||
    ((query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList);
  (globalThis as unknown as { ResizeObserver?: unknown }).ResizeObserver =
    (globalThis as unknown as { ResizeObserver?: unknown }).ResizeObserver ||
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (window as unknown as { desktop: unknown }).desktop = {
    permissionDecisionsList: list,
    permissionDecisionsRevoke: revoke,
    permissionDecisionsClear: clear,
  };
  SitePermissionsCard = (await import('../src/sections/settings/SitePermissionsCard'))
    .SitePermissionsCard;
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  list.mockClear();
  revoke.mockClear();
  clear.mockClear();
});

describe('SitePermissionsCard', () => {
  it('lists stored decisions with origin, permission, and outcome', async () => {
    await renderCard();
    expect(text()).toContain('站点权限');
    expect(text()).toContain('https://a.example');
    expect(text()).toContain('notifications');
    expect(text()).toContain('允许');
    expect(text()).toContain('https://b.example');
    expect(text()).toContain('media');
    expect(text()).toContain('拒绝');
  });

  it('revokes a single decision', async () => {
    await renderCard();
    clickButton('撤销', 0);
    await flush();
    expect(revoke).toHaveBeenCalledWith('https://a.example', 'notifications');
    expect(text()).not.toContain('https://a.example');
    expect(text()).toContain('https://b.example');
  });

  it('clears all decisions after confirmation', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await renderCard();
    clickButton('全部清除');
    await flush();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(text()).toContain('暂无已记住的授权决定');
    confirmSpy.mockRestore();
  });
});
