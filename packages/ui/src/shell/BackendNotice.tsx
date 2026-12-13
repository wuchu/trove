import { Alert, Button } from 'antd';
import type { BackendState } from '../bridge/types';
import { useI18n } from '../i18n';

/** BackendManager keeps at most 3 automatic restart attempts (design D4). */
export const BACKEND_MAX_RESTARTS = 3;

export function shouldShowBackendNotice(state: BackendState | null | undefined): boolean {
  return state?.status === 'restarting' || state?.status === 'unavailable';
}

export interface BackendNoticeProps {
  state: BackendState;
  onRestart: () => void;
}

/**
 * Shell-level banner for backend crashes/restarts. The settings page keeps
 * the detailed view; this exists so a crash is visible without leaving the
 * current section, including when the restart budget is exhausted.
 */
export function BackendNotice({ state, onRestart }: BackendNoticeProps) {
  const { t } = useI18n();
  const restarting = state.status === 'restarting';
  return (
    <Alert
      className="backend-notice"
      type={restarting ? 'warning' : 'error'}
      showIcon
      message={t(restarting ? 'backend.banner.restarting' : 'backend.banner.unavailable')}
      description={[
        t('backend.banner.restartCount', {
          count: state.restarts,
          max: BACKEND_MAX_RESTARTS,
        }),
        state.error ?? '',
      ]
        .filter(Boolean)
        .join(' · ')}
      action={
        <Button size="small" onClick={onRestart}>
          {t('backend.banner.restartNow')}
        </Button>
      }
    />
  );
}
