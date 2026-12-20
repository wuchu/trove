import type { BaseWindow, View, WebContentsView } from 'electron';

/**
 * True only while the window's native object is alive. The JS wrapper of a
 * destroyed BaseWindow stays truthy, so `win &&` checks are not enough —
 * reading `contentView` on a destroyed window throws "Object has been
 * destroyed".
 */
export function isLiveWindow(win: BaseWindow | null | undefined): win is BaseWindow {
  return !!win && !win.isDestroyed();
}

/** Attachment check that never touches a destroyed window's `contentView`. */
export function isViewAttachedTo(win: BaseWindow | null, view: View): boolean {
  if (!isLiveWindow(win)) return false;
  const contents = (view as WebContentsView).webContents;
  if (contents?.isDestroyed?.()) return false;
  return win.contentView.children.includes(view);
}

/** Run one teardown step, reporting the failure instead of propagating it. */
export function runTeardownStep(
  step: string,
  fn: () => void,
  onError: (step: string, error: unknown) => void
): void {
  try {
    fn();
  } catch (error) {
    onError(step, error);
  }
}
