import { describe, expect, it } from 'vitest';
import {
  canonicalIndexHost,
  keychainServersForHost,
  normalizeHost,
  parseHttpsHost,
} from '../src/credentials/host-match';

describe('parseHttpsHost', () => {
  it('accepts https URLs and lowercases the host', () => {
    expect(parseHttpsHost('https://Example.COM/Login')).toBe('example.com');
  });

  it('ignores ports and paths', () => {
    expect(parseHttpsHost('https://example.com:8443/signin')).toBe('example.com');
  });

  it('rejects http and non-web schemes', () => {
    expect(parseHttpsHost('http://example.com/')).toBeNull();
    expect(parseHttpsHost('ftp://example.com/')).toBeNull();
    expect(parseHttpsHost('about:blank')).toBeNull();
  });

  it('rejects malformed input', () => {
    expect(parseHttpsHost('not a url')).toBeNull();
    expect(parseHttpsHost('')).toBeNull();
  });

  it('keeps subdomains intact', () => {
    expect(parseHttpsHost('https://login.example.com/')).toBe('login.example.com');
  });
});

describe('canonicalIndexHost', () => {
  it('strips a single leading www label', () => {
    expect(canonicalIndexHost('www.example.com')).toBe('example.com');
    expect(canonicalIndexHost('www.www.example.com')).toBe('www.example.com');
  });

  it('leaves other hosts alone', () => {
    expect(canonicalIndexHost('login.example.com')).toBe('login.example.com');
  });
});

describe('keychainServersForHost', () => {
  it('tries the exact host first, then the www-stripped host', () => {
    expect(keychainServersForHost('www.example.com')).toEqual(['www.example.com', 'example.com']);
  });

  it('does not widen a subdomain to its parent', () => {
    expect(keychainServersForHost('login.example.com')).toEqual(['login.example.com']);
  });

  it('returns nothing for an empty host', () => {
    expect(keychainServersForHost('  ')).toEqual([]);
  });
});

describe('normalizeHost', () => {
  it('trims, lowercases, and drops a trailing dot', () => {
    expect(normalizeHost(' Example.COM. ')).toBe('example.com');
  });
});
