import { parseHttpsHost } from './host-match';

export const KEYCHAIN_FILL_MENU_LIMIT = 10;

export interface KeychainMenuGateInput {
  enabled: boolean;
  tabKind: 'page' | 'internal';
  owner: 'user' | 'agent';
  url: string;
  formControlType: string;
}

/** Gate order matters: disabled and non-user page tabs never reach a lookup. */
export function keychainFillEligible(input: KeychainMenuGateInput): boolean {
  if (!input.enabled) return false;
  if (input.tabKind !== 'page') return false;
  if (input.owner !== 'user') return false;
  if (input.formControlType !== 'input-password') return false;
  return parseHttpsHost(input.url) !== null;
}

export function mergeAccountCandidates(pageUsername: string | null, indexed: string[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  const candidates = [pageUsername, ...indexed];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const name = candidate.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    merged.push(name);
    if (merged.length >= KEYCHAIN_FILL_MENU_LIMIT) break;
  }
  return merged;
}
