import { describe, expect, it, vi } from 'vitest';
import {
  createMemoryPermissionStore,
  MAX_SITE_PERMISSION_DECISIONS,
  sanitizeSitePermissions,
} from '../src/permissions';

describe('createMemoryPermissionStore', () => {
  it('sets, reads, removes, and clears decisions', () => {
    const store = createMemoryPermissionStore();
    store.set('https://a.example', 'notifications', true);
    store.set('https://a.example', 'media', false);
    expect(store.get('https://a.example', 'notifications')).toBe(true);
    expect(store.get('https://a.example', 'media')).toBe(false);
    expect(store.get('https://b.example', 'media')).toBeUndefined();
    expect(store.list()).toHaveLength(2);

    expect(store.remove('https://a.example', 'media')).toBe(true);
    expect(store.remove('https://a.example', 'media')).toBe(false);
    expect(store.list()).toHaveLength(1);

    store.clear();
    expect(store.list()).toEqual([]);
  });

  it('notifies on change except for duplicate decisions', () => {
    const onChange = vi.fn();
    const store = createMemoryPermissionStore([], onChange);
    store.set('https://a.example', 'notifications', true);
    expect(onChange).toHaveBeenCalledTimes(1);
    store.set('https://a.example', 'notifications', true);
    expect(onChange).toHaveBeenCalledTimes(1);
    store.set('https://a.example', 'notifications', false);
    expect(onChange).toHaveBeenCalledTimes(2);
    store.remove('https://missing.example', 'media');
    expect(onChange).toHaveBeenCalledTimes(2);
    store.clear();
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('seeds from stored decisions', () => {
    const store = createMemoryPermissionStore([
      { origin: 'https://a.example', permission: 'notifications', allowed: true, decidedAt: 5 },
    ]);
    expect(store.get('https://a.example', 'notifications')).toBe(true);
  });

  it('evicts the oldest decision beyond the cap', () => {
    const now = vi.spyOn(Date, 'now');
    const store = createMemoryPermissionStore();
    for (let index = 0; index < MAX_SITE_PERMISSION_DECISIONS + 5; index += 1) {
      now.mockReturnValue(index);
      store.set(`https://site-${index}.example`, 'notifications', true);
    }
    now.mockRestore();
    const list = store.list();
    expect(list).toHaveLength(MAX_SITE_PERMISSION_DECISIONS);
    expect(list.some((entry) => entry.origin === 'https://site-0.example')).toBe(false);
    expect(
      list.some(
        (entry) => entry.origin === `https://site-${MAX_SITE_PERMISSION_DECISIONS + 4}.example`
      )
    ).toBe(true);
  });
});

describe('sanitizeSitePermissions', () => {
  it('returns an empty list for non-array input', () => {
    expect(sanitizeSitePermissions(undefined)).toEqual([]);
    expect(sanitizeSitePermissions({})).toEqual([]);
    expect(sanitizeSitePermissions('x')).toEqual([]);
  });
});
