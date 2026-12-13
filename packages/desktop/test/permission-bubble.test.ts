import { describe, expect, it } from 'vitest';
import {
  permissionInputAction,
  resolvePermissionBubbleView,
} from '../src/browser/permission-bubble';
import type { PermissionRequestState } from '../src/ipc/contract';

function request(id: string, tabId: string | null): PermissionRequestState {
  return {
    id,
    tabId,
    permission: 'media',
    origin: `https://${id}.example`,
    requestingUrl: `https://${id}.example/page`,
  };
}

const base = {
  isHome: true,
  activeTabId: 'tab-a',
  requests: [] as PermissionRequestState[],
  dismissedRequestId: null,
  forcedRequestId: null,
  addressFocused: false,
  chromePopoverOpen: false,
  confirmOpen: false,
};

describe('resolvePermissionBubbleView', () => {
  it('shows the active tab head request with the tab pending count', () => {
    const decision = resolvePermissionBubbleView({
      ...base,
      requests: [request('a1', 'tab-a'), request('b1', 'tab-b'), request('a2', 'tab-a')],
    });
    expect(decision).toEqual({
      visible: true,
      request: request('a1', 'tab-a'),
      pending: 1,
    });
  });

  it('waits for requests that belong to a background tab', () => {
    const decision = resolvePermissionBubbleView({
      ...base,
      requests: [request('b1', 'tab-b')],
    });
    expect(decision).toEqual({ visible: false, request: null, pending: 0 });
  });

  it('ignores requests without a tracked tab', () => {
    const decision = resolvePermissionBubbleView({
      ...base,
      requests: [request('orphan', null)],
    });
    expect(decision.visible).toBe(false);
  });

  it('hides outside Home or with no active tab', () => {
    expect(
      resolvePermissionBubbleView({ ...base, isHome: false, requests: [request('a1', 'tab-a')] })
        .visible
    ).toBe(false);
    expect(
      resolvePermissionBubbleView({
        ...base,
        activeTabId: null,
        requests: [request('a1', 'tab-a')],
      }).visible
    ).toBe(false);
  });

  it('defers to address focus, the tools menu, and the confirm modal', () => {
    const requests = [request('a1', 'tab-a')];
    expect(resolvePermissionBubbleView({ ...base, requests, addressFocused: true }).visible).toBe(
      false
    );
    expect(
      resolvePermissionBubbleView({ ...base, requests, chromePopoverOpen: true }).visible
    ).toBe(false);
    expect(resolvePermissionBubbleView({ ...base, requests, confirmOpen: true }).visible).toBe(
      false
    );
  });

  it('keeps a dismissed request hidden without promoting the next one', () => {
    const requests = [request('a1', 'tab-a'), request('a2', 'tab-a')];
    const decision = resolvePermissionBubbleView({
      ...base,
      requests,
      dismissedRequestId: 'a1',
    });
    expect(decision.visible).toBe(false);
    expect(decision.request?.id).toBe('a1');
    expect(decision.pending).toBe(1);
  });

  it('lets an explicit badge open bypass dismissal for the head request', () => {
    const decision = resolvePermissionBubbleView({
      ...base,
      requests: [request('a1', 'tab-a')],
      dismissedRequestId: 'a1',
      forcedRequestId: 'a1',
    });
    expect(decision.visible).toBe(true);
    expect(decision.request?.id).toBe('a1');
  });

  it('does not force a different head after the forced request resolves', () => {
    const decision = resolvePermissionBubbleView({
      ...base,
      requests: [request('a2', 'tab-a')],
      dismissedRequestId: 'a1',
      forcedRequestId: 'a1',
    });
    expect(decision.visible).toBe(true);
    expect(decision.request?.id).toBe('a2');
  });
});

describe('permissionInputAction', () => {
  it('dismisses on Escape without letting the page handle it', () => {
    expect(permissionInputAction({ type: 'keyDown', key: 'Escape' })).toBe('dismiss-and-prevent');
    expect(permissionInputAction({ type: 'keyUp', key: 'Escape' })).toBe('pass');
    expect(permissionInputAction({ type: 'keyDown', key: 'a' })).toBe('pass');
  });

  it('dismisses on pointer input while letting the page receive it', () => {
    expect(permissionInputAction({ type: 'mouseDown' })).toBe('dismiss');
    expect(permissionInputAction({ type: 'mouseWheel' })).toBe('dismiss');
    expect(permissionInputAction({ type: 'mouseUp' })).toBe('dismiss');
    expect(permissionInputAction({ type: 'contextMenu' })).toBe('dismiss');
    expect(permissionInputAction({ type: 'mouseMove' })).toBe('pass');
  });
});
