import { describe, expect, it } from 'vitest';
import {
  clampLoadProgress,
  initialLoadBarState,
  reduceLoadBar,
  type LoadBarState,
} from '../src/shell/load-progress';
import {
  advanceLoadProgress,
  creepLoadProgress,
  easeLoadProgress,
  LOAD_PROGRESS_CREEP_CEILING,
} from '../src/shell/use-load-progress';

describe('clampLoadProgress', () => {
  it('keeps values inside 0–1', () => {
    expect(clampLoadProgress(-0.2)).toBe(0);
    expect(clampLoadProgress(0.55)).toBe(0.55);
    expect(clampLoadProgress(3)).toBe(1);
  });

  it('treats non-finite values as idle', () => {
    expect(clampLoadProgress(Number.NaN)).toBe(0);
    expect(clampLoadProgress(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

const sync = (loading: boolean, progress: number, tabId: string | null = 'tab-a') =>
  ({ type: 'sync', loading, progress, tabId }) as const;

describe('reduceLoadBar', () => {
  it('shows the reported estimate while loading', () => {
    const state = reduceLoadBar(initialLoadBarState, sync(true, 0.55));
    expect(state).toEqual({ phase: 'loading', value: 0.55, tabId: 'tab-a' });
  });

  it('clamps checkpoint values from the main process', () => {
    expect(reduceLoadBar(initialLoadBarState, sync(true, 2))).toEqual({
      phase: 'loading',
      value: 1,
      tabId: 'tab-a',
    });
  });

  it('holds the extent in completing instead of filling immediately', () => {
    const loading: LoadBarState = { phase: 'loading', value: 0.92, tabId: 'tab-a' };
    expect(reduceLoadBar(loading, sync(false, 1))).toEqual({
      phase: 'completing',
      value: 0.92,
      tabId: 'tab-a',
    });
  });

  it('settles into a faded completion and hides afterwards', () => {
    const completing: LoadBarState = { phase: 'completing', value: 0.92, tabId: 'tab-a' };
    const fading = reduceLoadBar(completing, { type: 'settle' });
    expect(fading).toEqual({ phase: 'fading', value: 1, tabId: 'tab-a' });
    expect(reduceLoadBar(fading, { type: 'hide' })).toEqual({
      phase: 'hidden',
      value: 0,
      tabId: 'tab-a',
    });
  });

  it('ignores settle and hide outside their phases', () => {
    const loading: LoadBarState = { phase: 'loading', value: 0.3, tabId: 'tab-a' };
    expect(reduceLoadBar(loading, { type: 'settle' })).toBe(loading);
    expect(reduceLoadBar(loading, { type: 'hide' })).toBe(loading);
  });

  it('resumes from the held extent when a new load starts inside the window', () => {
    const completing: LoadBarState = { phase: 'completing', value: 0.92, tabId: 'tab-a' };
    expect(reduceLoadBar(completing, sync(true, 0.08))).toEqual({
      phase: 'loading',
      value: 0.92,
      tabId: 'tab-a',
    });
    expect(reduceLoadBar(completing, sync(true, 0.95))).toEqual({
      phase: 'loading',
      value: 0.95,
      tabId: 'tab-a',
    });
  });

  it('restarts from the first checkpoint after the fade began', () => {
    const fading: LoadBarState = { phase: 'fading', value: 1, tabId: 'tab-a' };
    expect(reduceLoadBar(fading, sync(true, 0.08))).toEqual({
      phase: 'loading',
      value: 0.08,
      tabId: 'tab-a',
    });
  });

  it('stays hidden when an idle snapshot arrives', () => {
    expect(reduceLoadBar(initialLoadBarState, sync(false, 0))).toBe(initialLoadBarState);
  });

  it('never carries a bar across tabs', () => {
    const completing: LoadBarState = { phase: 'completing', value: 0.92, tabId: 'tab-a' };
    expect(reduceLoadBar(completing, sync(false, 0, 'tab-b'))).toEqual({
      phase: 'hidden',
      value: 0,
      tabId: 'tab-b',
    });
    expect(reduceLoadBar(completing, sync(true, 0.08, 'tab-b'))).toEqual({
      phase: 'loading',
      value: 0.08,
      tabId: 'tab-b',
    });
  });

  it('returns the same state for an unchanged loading snapshot', () => {
    const loading: LoadBarState = { phase: 'loading', value: 0.55, tabId: 'tab-a' };
    expect(reduceLoadBar(loading, sync(true, 0.55))).toBe(loading);
  });
});

describe('easeLoadProgress', () => {
  it('moves toward the target without overshooting', () => {
    const next = easeLoadProgress(0, 0.55, 120);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(0.55);
  });

  it('never moves backwards when the target drops', () => {
    expect(easeLoadProgress(0.7, 0.3, 120)).toBe(0.7);
  });

  it('converges on the target across frames', () => {
    let display = 0;
    for (let frame = 0; frame < 60; frame += 1) display = easeLoadProgress(display, 0.75, 16);
    expect(display).toBeCloseTo(0.75, 3);
  });

  it('keeps the extent for a zero-length step', () => {
    expect(easeLoadProgress(0.4, 0.9, 0)).toBe(0.4);
  });
});

describe('creepLoadProgress', () => {
  it('advances about one percent per second', () => {
    expect(creepLoadProgress(0.5, 1000)).toBeCloseTo(0.51, 4);
  });

  it('stops at the creep ceiling', () => {
    expect(creepLoadProgress(0.985, 5000)).toBe(LOAD_PROGRESS_CREEP_CEILING);
  });

  it('keeps the extent for a zero-length step', () => {
    expect(creepLoadProgress(0.5, 0)).toBe(0.5);
  });
});

describe('advanceLoadProgress', () => {
  it('keeps creeping after a checkpoint is reached', () => {
    expect(advanceLoadProgress(0.5, 0.5, 'loading', 1000)).toBeCloseTo(0.51, 4);
  });

  it('holds the extent while completing', () => {
    expect(advanceLoadProgress(0.92, 0.92, 'completing', 1000)).toBe(0.92);
  });

  it('fills to the end while fading', () => {
    const next = advanceLoadProgress(0.92, 1, 'fading', 150);
    expect(next).toBeGreaterThan(0.92);
    expect(next).toBeLessThanOrEqual(1);
  });

  it('never passes the creep ceiling while loading', () => {
    expect(advanceLoadProgress(0.989, 0.92, 'loading', 1000)).toBe(LOAD_PROGRESS_CREEP_CEILING);
  });
});
