import { createRequire } from 'node:module';
import { resolveWindowOrderAddonPath } from '../window/window-order';

export interface NativeOmniboxRow {
  title: string;
  subtitle?: string;
  kind: string;
}

export interface NativeOmniboxAddon {
  omniboxCreate(windowHandle: Buffer, onSelect: (index: number) => void): number;
  omniboxSetFrame(id: number, rect: { x: number; y: number; width: number; height: number }): void;
  omniboxSetRows(id: number, rows: NativeOmniboxRow[]): void;
  omniboxSetSelected(id: number, index: number): void;
  omniboxShow(id: number): void;
  omniboxHide(id: number): void;
  omniboxDestroy(id: number): void;
}

const requireNative = createRequire(__filename);

let cache: NativeOmniboxAddon | null = null;
let loaded = false;

export function loadNativeOmnibox(): NativeOmniboxAddon | null {
  if (loaded) return cache;
  loaded = true;
  if (process.platform !== 'darwin') return null;
  const addonPath = resolveWindowOrderAddonPath();
  if (!addonPath) return null;
  try {
    const addon = requireNative(addonPath) as Partial<NativeOmniboxAddon>;
    if (typeof addon.omniboxCreate !== 'function') return null;
    cache = addon as NativeOmniboxAddon;
  } catch (error) {
    console.warn(
      '[omnibox] native strip unavailable:',
      error instanceof Error ? error.message : String(error)
    );
    return null;
  }
  return cache;
}
