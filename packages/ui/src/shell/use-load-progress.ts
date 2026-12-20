import { useEffect, useLayoutEffect, useRef } from 'react';
import type { LoadBarState } from './load-progress';

export const LOAD_PROGRESS_TAU_MS = 120;
export const LOAD_PROGRESS_CREEP_PER_SECOND = 0.01;
export const LOAD_PROGRESS_CREEP_CEILING = 0.99;

export interface LoadProgressLayerInput {
  phase: LoadBarState['phase'];
  value: number;
}

/** Exponential approach; a lower target never pulls the bar backwards. */
export function easeLoadProgress(current: number, target: number, dtMs: number): number {
  if (dtMs <= 0) return current;
  const goal = Math.max(current, target);
  return current + (goal - current) * (1 - Math.exp(-dtMs / LOAD_PROGRESS_TAU_MS));
}

/*
 * Browser-style trickle: without it a long stretch with no checkpoints freezes
 * the bar, and the next checkpoint reads as a jump.
 */
export function creepLoadProgress(current: number, dtMs: number): number {
  if (dtMs <= 0) return current;
  return Math.min(
    LOAD_PROGRESS_CREEP_CEILING,
    current + (LOAD_PROGRESS_CREEP_PER_SECOND * dtMs) / 1000
  );
}

export function advanceLoadProgress(
  current: number,
  target: number,
  phase: LoadBarState['phase'],
  dtMs: number
): number {
  let next = easeLoadProgress(current, target, dtMs);
  if (phase === 'loading') {
    next = Math.max(next, creepLoadProgress(current, dtMs));
    next = Math.min(next, Math.max(target, LOAD_PROGRESS_CREEP_CEILING));
  }
  return next;
}

export function useLoadProgressLayer({ phase, value }: LoadProgressLayerInput) {
  const layerRef = useRef<HTMLSpanElement | null>(null);
  const display = useRef(0);
  const target = useRef(value);
  const currentPhase = useRef(phase);
  const reducedMotion = useRef(false);

  const write = (extent: number) => {
    layerRef.current?.style.setProperty('--address-progress', extent.toFixed(4));
  };

  useEffect(() => {
    // jsdom (unit tests) has no matchMedia; motion then never applies.
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotion.current = query.matches;
      if (query.matches) {
        display.current = Math.max(display.current, target.current);
        write(display.current);
      }
    };
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  useLayoutEffect(() => {
    const previous = currentPhase.current;
    currentPhase.current = phase;
    target.current = value;
    if (phase === 'hidden') {
      display.current = 0;
      write(0);
      return;
    }
    /*
     * A load that starts after the fade began is a new cycle. Reset the extent
     * directly so the bar never sweeps back from the previous completion.
     */
    if (phase === 'loading' && (previous === 'hidden' || previous === 'fading')) {
      display.current = value;
      write(value);
    }
  }, [phase, value]);

  useEffect(() => {
    if (phase === 'hidden') return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 64);
      last = now;
      display.current = reducedMotion.current
        ? Math.max(display.current, target.current)
        : advanceLoadProgress(display.current, target.current, currentPhase.current, dt);
      write(display.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  return layerRef;
}
