import type { WebContents } from 'electron';
import { writeCrashLog, type CrashProcess } from './crash-log';

/**
 * Crash recovery surfaces for renderer processes (design D6).
 *
 * `clean-exit` is the normal teardown path (view replacement, app quit), so
 * it is neither logged nor reloaded. Any other reason records a redacted
 * crash-log entry through the shared sink and, when a reload hook is given,
 * recovers the view in place — chrome state lives on disk, so a reload is
 * safe.
 */
export function wireRendererGone(
  contents: WebContents,
  options: { process: CrashProcess; subject: string; reload?: () => void }
): void {
  contents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    writeCrashLog({
      level: 'err',
      process: options.process,
      message: `${options.subject} renderer gone (reason ${details.reason}, exitCode ${details.exitCode})`,
    });
    options.reload?.();
  });
}

/**
 * A hung renderer is not a crash: log only, never force an exit. The user can
 * still close or wait it out, and the fuse in the crash guard handles true
 * exception loops. The main window is a `BaseWindow` (WebContentsView shell),
 * which carries no `unresponsive` event, so the signal is taken from the
 * chrome view's web contents — the renderer that drives the window UI.
 */
export function wireContentsUnresponsive(contents: WebContents, subject: string): void {
  contents.on('unresponsive', () => {
    writeCrashLog({
      level: 'warn',
      process: 'renderer',
      message: `${subject} renderer unresponsive`,
    });
  });
}
