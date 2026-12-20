import { describe, expect, it } from 'vitest';
import { resolveKeychainRequest } from '../src/credentials/request-gate';

const valid = {
  enabled: true,
  tabKind: 'page' as const,
  owner: 'user' as const,
  frameUrl: 'https://passport.example.com/login',
};

describe('resolveKeychainRequest', () => {
  it('accepts an enabled HTTPS user page frame and returns its host', () => {
    expect(resolveKeychainRequest(valid)).toEqual({ ok: true, host: 'passport.example.com' });
  });

  it('rejects when the preference is off', () => {
    expect(resolveKeychainRequest({ ...valid, enabled: false })).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('rejects internal and agent tabs', () => {
    expect(resolveKeychainRequest({ ...valid, tabKind: 'internal' })).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(resolveKeychainRequest({ ...valid, owner: 'agent' })).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('rejects missing, insecure, and non-web frame URLs', () => {
    expect(resolveKeychainRequest({ ...valid, frameUrl: null })).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(resolveKeychainRequest({ ...valid, frameUrl: 'http://example.com/' })).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(resolveKeychainRequest({ ...valid, frameUrl: 'data:text/html,x' })).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });
});
