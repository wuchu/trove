import type { PermissionRequestState } from '../ipc/contract';

export interface PermissionBubbleInput {
  isHome: boolean;
  activeTabId: string | null;
  requests: PermissionRequestState[];
  /** Request hidden after the user dismissed it; explicit opens bypass this. */
  dismissedRequestId: string | null;
  /** Request shown because the user activated the toolbar badge. */
  forcedRequestId: string | null;
  addressFocused: boolean;
  chromePopoverOpen: boolean;
  confirmOpen: boolean;
}

export interface PermissionBubbleDecision {
  visible: boolean;
  request: PermissionRequestState | null;
  pending: number;
}

export type PermissionInputAction = 'dismiss' | 'dismiss-and-prevent' | 'pass';

/** Maps a page input event to bubble dismissal; mouse input still reaches the page. */
export function permissionInputAction(input: {
  type: string;
  key?: string;
}): PermissionInputAction {
  if (input.type === 'keyDown' && input.key === 'Escape') return 'dismiss-and-prevent';
  if (
    input.type === 'mouseDown' ||
    input.type === 'mouseUp' ||
    input.type === 'mouseWheel' ||
    input.type === 'contextMenu'
  ) {
    return 'dismiss';
  }
  return 'pass';
}

/**
 * Picks the request the address-bar bubble should present. Requests belonging to
 * other tabs wait for their own tab; dismissal only hides the bubble and never
 * promotes the next queued request.
 */
export function resolvePermissionBubbleView(
  input: PermissionBubbleInput
): PermissionBubbleDecision {
  const hidden: PermissionBubbleDecision = { visible: false, request: null, pending: 0 };
  if (!input.isHome || !input.activeTabId) return hidden;

  const tabRequests = input.requests.filter((request) => request.tabId === input.activeTabId);
  const head = tabRequests[0];
  if (!head) return hidden;

  const pending = tabRequests.length - 1;
  const forced = input.forcedRequestId === head.id;
  const blocked =
    input.addressFocused ||
    input.chromePopoverOpen ||
    input.confirmOpen ||
    (!forced && input.dismissedRequestId === head.id);
  if (blocked) return { visible: false, request: head, pending };

  return { visible: true, request: head, pending };
}
