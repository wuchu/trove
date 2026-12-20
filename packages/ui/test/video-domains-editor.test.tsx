// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  VideoDomainsEditor,
  domainsToConfig,
  normalizeDomainInput,
  rowsFromConfig,
} from '../src/sections/settings/VideoDomainsEditor';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  class FakeResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function renderEditor(value: Parameters<typeof VideoDomainsEditor>[0]['value']) {
  const onCommit = vi.fn();
  const onInvalid = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(<VideoDomainsEditor value={value} onCommit={onCommit} onInvalid={onInvalid} />);
  });
  return { onCommit, onInvalid };
}

function buttonByText(label: string): HTMLButtonElement {
  const button = Array.from(container!.querySelectorAll('button')).find((node) =>
    node.textContent?.includes(label)
  );
  if (!button) throw new Error(`missing button ${label}`);
  return button as HTMLButtonElement;
}

function hostInputs(): HTMLInputElement[] {
  return Array.from(container!.querySelectorAll('input[aria-label="域名"]'));
}

function blur(input: HTMLInputElement): void {
  act(() => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
});

describe('domain helpers', () => {
  it('normalizes typed hosts', () => {
    expect(normalizeDomainInput(' Example.COM ')).toBe('example.com');
    expect(normalizeDomainInput('https://cdn.example.com/watch?v=1')).toBe('cdn.example.com');
    expect(normalizeDomainInput('*.example.com')).toBe('example.com');
    expect(normalizeDomainInput('example.com:8443/path')).toBe('example.com');
    expect(normalizeDomainInput('  ')).toBe('');
  });

  it('maps config rows both ways', () => {
    const rows = rowsFromConfig({
      'example.com': { mode: 'buffer-only', fillGaps: true },
      'other.test': { mode: 're-download', fillGaps: false },
    });
    expect(rows).toEqual([
      { host: 'example.com', mode: 'buffer-only', fillGaps: true, captureEnabled: true },
      { host: 'other.test', mode: 're-download', fillGaps: false, captureEnabled: true },
    ]);
    expect(domainsToConfig(rows)).toEqual({
      'example.com': { mode: 'buffer-only', fillGaps: true },
      'other.test': { mode: 're-download', fillGaps: false },
    });
  });
});

describe('VideoDomainsEditor', () => {
  it('adds a domain and commits it on blur', () => {
    const { onCommit } = renderEditor([
      {
        host: 'example.com',
        mode: 're-download',
        fillGaps: false,
        captureEnabled: true,
      },
    ]);
    act(() => buttonByText('添加域名').click());
    expect(hostInputs()).toHaveLength(2);

    const inputs = hostInputs();
    act(() => setInputValue(inputs[1], 'cdn.test'));
    blur(inputs[1]);

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(domainsToConfig(onCommit.mock.calls[0][0])).toEqual({
      'example.com': { mode: 're-download', fillGaps: false },
      'cdn.test': { mode: 're-download', fillGaps: false },
    });
  });

  it('rejects invalid hosts without committing', () => {
    const { onCommit, onInvalid } = renderEditor([
      {
        host: 'example.com',
        mode: 're-download',
        fillGaps: false,
        captureEnabled: true,
      },
    ]);
    const input = hostInputs()[0];
    act(() => setInputValue(input, 'bad host'));
    blur(input);

    expect(onCommit).not.toHaveBeenCalled();
    expect(onInvalid).toHaveBeenCalledWith('invalid', 'bad host');
  });

  it('rejects duplicate domains without committing', () => {
    const { onCommit, onInvalid } = renderEditor([
      {
        host: 'example.com',
        mode: 're-download',
        fillGaps: false,
        captureEnabled: true,
      },
      { host: '', mode: 're-download', fillGaps: false, captureEnabled: true },
    ]);
    const input = hostInputs()[1];
    act(() => setInputValue(input, 'example.com'));
    blur(input);

    expect(onCommit).not.toHaveBeenCalled();
    expect(onInvalid).toHaveBeenCalledWith('duplicate', 'example.com');
  });

  it('removes a domain', () => {
    const { onCommit } = renderEditor([
      {
        host: 'example.com',
        mode: 're-download',
        fillGaps: false,
        captureEnabled: true,
      },
      {
        host: 'other.test',
        mode: 'buffer-only',
        fillGaps: true,
        captureEnabled: true,
      },
    ]);
    act(() => buttonByText('移').click());

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0]).toEqual([
      {
        host: 'other.test',
        mode: 'buffer-only',
        fillGaps: true,
        captureEnabled: true,
      },
    ]);
  });

  it('toggles gap filling per domain', () => {
    const { onCommit } = renderEditor([
      {
        host: 'example.com',
        mode: 're-download',
        fillGaps: false,
        captureEnabled: true,
      },
    ]);
    const toggle = container!.querySelectorAll<HTMLButtonElement>('button[role="switch"]')[1];
    act(() => toggle!.click());

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0][0]).toMatchObject({
      host: 'example.com',
      fillGaps: true,
    });
  });
});
