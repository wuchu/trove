import {
  buildFillScript,
  buildUsernameProbeScript,
  type FillPoint,
  type FillValues,
} from './fill-script';

/** Minimal surface shared by `WebContents` and `WebFrameMain`. */
export interface FillTarget {
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
}

export async function executeCredentialFill(
  target: FillTarget,
  values: FillValues,
  point: FillPoint | null = null
): Promise<boolean> {
  try {
    const result = await target.executeJavaScript(buildFillScript(values, point), false);
    return Boolean(
      result && typeof result === 'object' && (result as { ok?: unknown }).ok === true
    );
  } catch {
    return false;
  }
}

export async function probeFormUsername(
  target: FillTarget,
  point: FillPoint | null = null
): Promise<string | null> {
  try {
    const result = await target.executeJavaScript(buildUsernameProbeScript(point), false);
    return typeof result === 'string' ? result : null;
  } catch {
    return null;
  }
}
