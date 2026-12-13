import { describe, expect, it } from 'vitest';
import {
  canonicalTroveUrl,
  internalRouteForUrl,
  isInternalRouteId,
  isTroveUrl,
  START_ROUTE_URL,
} from '../src/browser/internal-routes';

describe('internal routes', () => {
  it('canonicalizes host casing and a missing slash', () => {
    expect(canonicalTroveUrl('trove://Library')).toBe('trove://library/');
    expect(canonicalTroveUrl('trove://library/')).toBe('trove://library/');
    expect(canonicalTroveUrl('trove://library?x=1')).toBe('trove://library/?x=1');
  });

  it('keeps unknown hosts canonical for the not-found page', () => {
    expect(canonicalTroveUrl('trove://nope/')).toBe('trove://nope/');
  });

  it('resolves route definitions only at the route root', () => {
    expect(internalRouteForUrl('trove://library/')?.id).toBe('library');
    expect(internalRouteForUrl('trove://library')?.id).toBe('library');
    expect(internalRouteForUrl('trove://library/foo')).toBeNull();
    expect(internalRouteForUrl('trove://nope/')).toBeNull();
  });

  it('detects trove URLs', () => {
    expect(isTroveUrl('trove://start/')).toBe(true);
    expect(isTroveUrl('https://start/')).toBe(false);
    expect(isTroveUrl('not a url')).toBe(false);
  });

  it('exposes the start route constant and id guard', () => {
    expect(START_ROUTE_URL).toBe('trove://start/');
    expect(isInternalRouteId('automations')).toBe(true);
    expect(isInternalRouteId('nope')).toBe(false);
  });
});
