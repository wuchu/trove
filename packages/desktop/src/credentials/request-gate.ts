import { parseHttpsHost } from './host-match';

export interface KeychainRequestInput {
  enabled: boolean;
  tabKind: 'page' | 'internal';
  owner: 'user' | 'agent';
  frameUrl: string | null;
}

export type KeychainRequestGate =
  | { ok: true; host: string }
  | { ok: false; reason: 'unavailable' | 'invalid' };

/**
 * Binds a credential request to the frame that made it. The host always comes
 * from the frame URL, never from renderer-provided data.
 */
export function resolveKeychainRequest(input: KeychainRequestInput): KeychainRequestGate {
  if (!input.enabled) return { ok: false, reason: 'unavailable' };
  if (input.tabKind !== 'page' || input.owner !== 'user') {
    return { ok: false, reason: 'invalid' };
  }
  if (!input.frameUrl) return { ok: false, reason: 'invalid' };
  const host = parseHttpsHost(input.frameUrl);
  if (!host) return { ok: false, reason: 'invalid' };
  return { ok: true, host };
}
