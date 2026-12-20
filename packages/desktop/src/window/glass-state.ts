import type { GlassBackend, GlassState } from '../ipc/contract';

export type GlassStyle = 'regular' | 'clear';

/** `clear` is the product default for the chrome; the Copilot window opts into `regular`. */
export function resolveGlassStyle(env: NodeJS.ProcessEnv = process.env): GlassStyle {
  return env.BMR_GLASS_STYLE?.toLowerCase() === 'regular' ? 'regular' : 'clear';
}

export interface ResolveGlassInput {
  platform: NodeJS.Platform;
  disabled: boolean;
  reduceTransparency: boolean;
  fullscreen: boolean;
  liquidSupported: boolean;
  /** Liquid material style; defaults to `clear`. Ignored without liquid support. */
  liquidStyle?: GlassStyle;
}

/**
 * Decide whether translucent material is visible. The backend is chosen from
 * capability first; `fullscreen`, Reduce Transparency, and the env kill switch
 * only turn the material off, so callers can still report what would run.
 */
export function resolveGlassState(input: ResolveGlassInput): GlassState {
  if (input.platform !== 'darwin') {
    return {
      active: false,
      backend: 'opaque',
      materialStyle: 'none',
      reason: 'macOS only',
      fullscreen: input.fullscreen,
    };
  }
  if (input.disabled) {
    return {
      active: false,
      backend: 'opaque',
      materialStyle: 'none',
      reason: 'BMR_DISABLE_GLASS',
      fullscreen: input.fullscreen,
    };
  }
  if (input.reduceTransparency) {
    return {
      active: false,
      backend: 'opaque',
      materialStyle: 'none',
      reason: 'reduce-transparency',
      fullscreen: input.fullscreen,
    };
  }
  const backend: GlassBackend = input.liquidSupported ? 'liquid' : 'vibrancy';
  const materialStyle = input.liquidSupported
    ? (input.liquidStyle ?? 'clear')
    : ('classic' as const);
  if (input.fullscreen) {
    return {
      active: false,
      backend,
      materialStyle: 'none',
      reason: 'fullscreen',
      fullscreen: true,
    };
  }
  return { active: true, backend, materialStyle, reason: backend, fullscreen: false };
}
