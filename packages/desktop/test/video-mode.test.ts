import { describe, expect, it } from 'vitest';
import { hostMatchesSuffix, resolveVideoCapture } from '../src/capture/video-mode';

describe('resolveVideoCapture', () => {
  it('stays off when nothing matches', () => {
    expect(resolveVideoCapture('https://example.com/watch', undefined)).toEqual({
      mode: 'off',
      gapFill: false,
    });
    expect(
      resolveVideoCapture('not a url', { 'example.com': { mode: 'buffer-only', fillGaps: true } })
    ).toEqual({ mode: 'off', gapFill: false });
    expect(
      resolveVideoCapture('https://example.com/watch', {
        'other.test': { mode: 'buffer-only', fillGaps: true },
      })
    ).toEqual({ mode: 'off', gapFill: false });
  });

  it('matches suffix hosts and prefers the most specific entry', () => {
    const byHost = {
      'example.com': { mode: 'buffer-only' as const, fillGaps: true },
      'v.example.com': { mode: 're-download' as const, fillGaps: false },
    };
    expect(resolveVideoCapture('https://example.com/a', byHost)).toEqual({
      mode: 'buffer-only',
      gapFill: true,
    });
    expect(resolveVideoCapture('https://cdn.example.com/a', byHost)).toEqual({
      mode: 'buffer-only',
      gapFill: true,
    });
    expect(resolveVideoCapture('https://v.example.com/a', byHost)).toEqual({
      mode: 're-download',
      gapFill: false,
    });
    expect(resolveVideoCapture('https://sub.v.example.com/a', byHost)).toEqual({
      mode: 're-download',
      gapFill: false,
    });
    expect(resolveVideoCapture('https://example.com.evil.test/a', byHost)).toEqual({
      mode: 'off',
      gapFill: false,
    });
  });

  it('ignores invalid entries', () => {
    const byHost = { 'example.com': { mode: 'off' as never, fillGaps: true } };
    expect(resolveVideoCapture('https://example.com/a', byHost)).toEqual({
      mode: 'off',
      gapFill: false,
    });
  });

  it('normalizes wildcard suffixes', () => {
    expect(hostMatchesSuffix('v.example.com', '*.example.com')).toBe(true);
    expect(hostMatchesSuffix('example.com', 'example.com')).toBe(true);
    expect(hostMatchesSuffix('badexample.com', 'example.com')).toBe(false);
  });
});
