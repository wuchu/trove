import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  EVENTS,
  IPC,
  isAllowedNavigationUrl,
  isVideoMode,
  normalizeNavigationUrl,
  sanitizeCandidatePreviewInput,
  sanitizeCandidates,
} from '../src/ipc/contract';
import type {
  BrowserTabState,
  CandidatePreviewResult,
  PermissionBubbleState,
  PermissionQueueSnapshot,
  PermissionRequestState,
} from '../src/ipc/contract';

describe('IPC channels', () => {
  it('exposes the diagnostics channels', () => {
    expect(IPC.diagnosticsGetReport).toBe('desktop:diagnostics-get-report');
    expect(IPC.diagnosticsOpenLogs).toBe('desktop:diagnostics-open-logs');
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

describe('isVideoMode', () => {
  it('accepts only supported modes', () => {
    expect(isVideoMode('off')).toBe(true);
    expect(isVideoMode('re-download')).toBe(true);
    expect(isVideoMode('buffer-only')).toBe(true);
    expect(isVideoMode('auto')).toBe(false);
    expect(isVideoMode(null)).toBe(false);
  });
});

describe('sanitizeCandidates', () => {
  it('keeps well-formed candidates and drops junk', () => {
    const result = sanitizeCandidates([
      {
        id: 'img:https://example.com/a.png',
        kind: 'img',
        url: 'https://example.com/a.png',
        pageUrl: 'https://example.com/',
        width: 100,
        height: 200,
      },
      { kind: 'img', url: 42 },
      null,
    ]);

    expect(result).toEqual([
      {
        id: 'img:https://example.com/a.png',
        kind: 'img',
        url: 'https://example.com/a.png',
        pageUrl: 'https://example.com/',
        width: 100,
        height: 200,
        label: undefined,
        mimeType: undefined,
      },
    ]);
  });

  it('rejects non-arrays and empty lists', () => {
    expect(sanitizeCandidates(null)).toBeNull();
    expect(sanitizeCandidates([])).toBeNull();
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

describe('sanitizeCandidatePreviewInput', () => {
  it('keeps a well-formed request and trims the url', () => {
    expect(
      sanitizeCandidatePreviewInput({
        tabId: 'tab-1',
        url: '  https://cdn.test/a.png  ',
        pageUrl: 'https://site.test/',
      })
    ).toEqual({ tabId: 'tab-1', url: 'https://cdn.test/a.png', pageUrl: 'https://site.test/' });
  });

  it('drops optional fields that are not strings', () => {
    expect(sanitizeCandidatePreviewInput({ url: 'https://cdn.test/a.png' })).toEqual({
      tabId: undefined,
      url: 'https://cdn.test/a.png',
      pageUrl: undefined,
    });
  });

  it('rejects missing, empty, or oversized urls', () => {
    expect(sanitizeCandidatePreviewInput(null)).toBeNull();
    expect(sanitizeCandidatePreviewInput({ url: '' })).toBeNull();
    expect(
      sanitizeCandidatePreviewInput({ url: `https://cdn.test/${'a'.repeat(5000)}` })
    ).toBeNull();
    expect(sanitizeCandidatePreviewInput({ url: 42 })).toBeNull();
  });
});

describe('capture preview surface', () => {
  it('routes candidate previews through their own channel', () => {
    expect(IPC.capturePreviewCandidate).toBe('desktop:capture-preview-candidate');
  });

  it('returns a success data URL or a coarse error code', () => {
    expectTypeOf<CandidatePreviewResult>().toEqualTypeOf<
      { ok: true; dataUrl: string } | { ok: false; error: string }
    >();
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
