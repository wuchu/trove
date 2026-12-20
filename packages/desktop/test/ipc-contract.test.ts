import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  EVENTS,
  IPC,
  isAllowedNavigationUrl,
  normalizeNavigationUrl,
  normalizeToolsMenuAction,
  normalizeToolsMenuStateInput,
  sanitizeHoverPreviewInput,
} from '../src/ipc/contract';
import type {
  BrowserTabState,
  PermissionBubbleState,
  PermissionQueueSnapshot,
  PermissionRequestState,
} from '../src/ipc/contract';

describe('IPC channels', () => {
  it('exposes the diagnostics channels', () => {
    expect(IPC.diagnosticsGetReport).toBe('desktop:diagnostics-get-report');
    expect(IPC.diagnosticsOpenLogs).toBe('desktop:diagnostics-open-logs');
  });

  it('exposes the keychain autofill preference channel', () => {
    expect(IPC.appSetKeychainAutofill).toBe('desktop:app-set-keychain-autofill');
  });

  it('exposes the capture panel width channel', () => {
    expect(IPC.capturePanelWidth).toBe('desktop:capture-panel-width');
  });
});

describe('normalizeNavigationUrl', () => {
  it('adds https for bare hosts', () => {
    expect(normalizeNavigationUrl('example.com')).toBe('https://example.com/');
  });

  it('keeps http and https URLs', () => {
    expect(normalizeNavigationUrl('http://example.com/path')).toBe('http://example.com/path');
    expect(normalizeNavigationUrl('https://example.com/path')).toBe('https://example.com/path');
  });

  it('supports localhost with a port', () => {
    expect(normalizeNavigationUrl('localhost:3000')).toBe('https://localhost:3000/');
  });

  it('rejects non-web schemes', () => {
    expect(normalizeNavigationUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeNavigationUrl('javascript:alert(1)')).toBeNull();
  });

  it('rejects empty and malformed input', () => {
    expect(normalizeNavigationUrl('')).toBeNull();
    expect(normalizeNavigationUrl('   ')).toBeNull();
    expect(normalizeNavigationUrl('not a url')).toBeNull();
  });
});

describe('isAllowedNavigationUrl', () => {
  it('mirrors normalization', () => {
    expect(isAllowedNavigationUrl('example.com')).toBe(true);
    expect(isAllowedNavigationUrl('file:///etc/passwd')).toBe(false);
  });
});

describe('sanitizeHoverPreviewInput', () => {
  it('accepts a sized preview for http and data sources', () => {
    expect(
      sanitizeHoverPreviewInput({
        url: ' https://cdn.test/a.png ',
        width: 420,
        height: 315,
        anchorTop: 12,
      })
    ).toMatchObject({
      url: 'https://cdn.test/a.png',
      width: 420,
      height: 315,
      anchorTop: 12,
    });
    expect(
      sanitizeHoverPreviewInput({
        url: 'data:image/png;base64,AAAA',
        width: 160,
        height: 120,
        anchorTop: 0,
      })
    ).toMatchObject({ url: 'data:image/png;base64,AAAA' });
  });

  it('accepts error mode without a source', () => {
    expect(
      sanitizeHoverPreviewInput({ error: true, width: 160, height: 120, anchorTop: 4 })
    ).toMatchObject({ error: true, width: 160, height: 120, anchorTop: 4 });
  });

  it('rejects non-renderable sources and invalid sizes', () => {
    expect(
      sanitizeHoverPreviewInput({ url: 'blob:https://a/1', width: 200, height: 200, anchorTop: 0 })
    ).toBeNull();
    expect(
      sanitizeHoverPreviewInput({
        url: 'file:///etc/passwd',
        width: 200,
        height: 200,
        anchorTop: 0,
      })
    ).toBeNull();
    expect(
      sanitizeHoverPreviewInput({ width: 10, height: 200, anchorTop: 0, error: true })
    ).toBeNull();
    expect(
      sanitizeHoverPreviewInput({ width: 200, height: 200, anchorTop: -1, error: true })
    ).toBeNull();
    expect(
      sanitizeHoverPreviewInput({ width: '200', height: 200, anchorTop: 0, error: true })
    ).toBeNull();
    expect(sanitizeHoverPreviewInput(null)).toBeNull();
  });
});

describe('permission IPC surface', () => {
  it('exposes the decision channels and queue event', () => {
    expect(IPC.permissionDecisionsList).toBe('desktop:permission-decisions-list');
    expect(IPC.permissionDecisionsRevoke).toBe('desktop:permission-decisions-revoke');
    expect(IPC.permissionDecisionsClear).toBe('desktop:permission-decisions-clear');
    expect(EVENTS.permissionQueue).toBe('desktop:permission-queue');
    expect('permissionRequest' in EVENTS).toBe(false);
    expect('permissionResolved' in EVENTS).toBe(false);
  });

  it('exposes the address-bar bubble surface', () => {
    expect(IPC.permissionBubbleOpen).toBe('desktop:permission-bubble-open');
    expect(IPC.permissionBubbleDismiss).toBe('desktop:permission-bubble-dismiss');
    expect(IPC.permissionBubbleAnchor).toBe('desktop:permission-bubble-anchor');
    expect(IPC.permissionBubbleHeight).toBe('desktop:permission-bubble-height');
    expect(IPC.permissionBubbleFocus).toBe('desktop:permission-bubble-focus');
    expect(EVENTS.permissionBubbleState).toBe('desktop:permission-bubble-state');
  });

  it('attributes pending requests to their tab and drops the timeout notice', () => {
    expectTypeOf<PermissionQueueSnapshot>().toEqualTypeOf<{
      requests: PermissionRequestState[];
    }>();
    expectTypeOf<PermissionRequestState['tabId']>().toEqualTypeOf<string | null>();
    expectTypeOf<PermissionBubbleState>().toEqualTypeOf<{
      request: PermissionRequestState | null;
      pending: number;
    }>();
  });
});

describe('tab identity surface', () => {
  it('publishes favicon, audio, connection, and pending-url state', () => {
    expectTypeOf<BrowserTabState['faviconUrl']>().toEqualTypeOf<string | null>();
    expectTypeOf<BrowserTabState['audible']>().toEqualTypeOf<boolean>();
    expectTypeOf<BrowserTabState['muted']>().toEqualTypeOf<boolean>();
    expectTypeOf<BrowserTabState['secure']>().toEqualTypeOf<boolean>();
    expectTypeOf<BrowserTabState['pendingUrl']>().toEqualTypeOf<string | null>();
  });

  it('routes icon lookup and per-tab muting through their own channels', () => {
    expect(IPC.tabFavicon).toBe('desktop:tab-favicon');
    expect(IPC.tabSetMuted).toBe('desktop:tab-set-muted');
  });
});

const toolsMenuItem = {
  key: 'find',
  icon: 'search',
  label: '页内查找',
  shortcut: '⌘F',
} as const;

describe('tools menu overlay surface', () => {
  it('exposes the state/action channels and events', () => {
    expect(IPC.toolsMenuState).toBe('desktop:tools-menu-state');
    expect(IPC.toolsMenuAction).toBe('desktop:tools-menu-action');
    expect(EVENTS.toolsMenuSnapshot).toBe('desktop:tools-menu-snapshot');
    expect(EVENTS.toolsMenuActionEvent).toBe('desktop:tools-menu-action-event');
  });

  it('accepts a well-formed open payload', () => {
    const parsed = normalizeToolsMenuStateInput({
      open: true,
      snapshot: { items: [toolsMenuItem], anchor: { x: 10, y: 20, width: 32, height: 32 } },
    });
    expect(parsed).toEqual({
      open: true,
      snapshot: {
        items: [{ ...toolsMenuItem }],
        anchor: { x: 10, y: 20, width: 32, height: 32 },
      },
    });
  });

  it('accepts close payloads and rejects malformed open payloads', () => {
    expect(normalizeToolsMenuStateInput({ open: false })).toEqual({ open: false });
    expect(normalizeToolsMenuStateInput({ open: true })).toBeNull();
    expect(
      normalizeToolsMenuStateInput({ open: true, snapshot: { items: [], anchor: { x: 0, y: 0 } } })
    ).toBeNull();
    expect(
      normalizeToolsMenuStateInput({
        open: true,
        snapshot: { items: [toolsMenuItem], anchor: { x: 0, y: NaN, width: 1, height: 1 } },
      })
    ).toBeNull();
    expect(normalizeToolsMenuStateInput('nope')).toBeNull();
  });

  it('drops invalid items but keeps valid ones', () => {
    const parsed = normalizeToolsMenuStateInput({
      open: true,
      snapshot: {
        items: [toolsMenuItem, { key: 'evil', label: 'x' }, { ...toolsMenuItem, label: '' }],
        anchor: { x: 0, y: 0, width: 10, height: 10 },
      },
    });
    if (!parsed || parsed.open !== true) throw new Error('expected an open snapshot');
    expect(parsed.snapshot.items).toHaveLength(1);
  });

  it('normalizes panel actions', () => {
    expect(normalizeToolsMenuAction({ type: 'close' })).toEqual({ type: 'close' });
    expect(normalizeToolsMenuAction({ type: 'select', key: 'zoom-in' })).toEqual({
      type: 'select',
      key: 'zoom-in',
    });
    expect(normalizeToolsMenuAction({ type: 'select', key: 'rotate' })).toBeNull();
    expect(normalizeToolsMenuAction({ type: 'select', key: 'delete-tab' })).toBeNull();
    expect(normalizeToolsMenuAction({})).toBeNull();
    expect(normalizeToolsMenuAction(null)).toBeNull();
  });
});
