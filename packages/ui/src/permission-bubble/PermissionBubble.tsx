import { useEffect, useRef, useState } from 'react';
import { CloseOutlined } from '@ant-design/icons';
import type { PermissionBubbleState } from '../bridge/types';
import { useI18n } from '../i18n';
import { PERMISSION_LABELS } from '../permission/labels';

const api = window.desktop;

export function PermissionBubble() {
  const { t } = useI18n();
  const [state, setState] = useState<PermissionBubbleState | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof api?.onPermissionBubbleState !== 'function') return;
    return api.onPermissionBubbleState((next) => setState(next));
  }, []);

  useEffect(() => {
    const report = () => {
      const height = cardRef.current?.getBoundingClientRect().height ?? 0;
      void api.permissionBubbleSetHeight(height).catch(() => undefined);
    };
    report();
    if (typeof ResizeObserver === 'undefined' || !cardRef.current) return;
    const observer = new ResizeObserver(report);
    observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, [state]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      void api.permissionBubbleDismiss().catch(() => undefined);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const request = state?.request ?? null;
  if (!request) return null;

  const labelKey = PERMISSION_LABELS[request.permission];
  const label = labelKey ? t(labelKey) : request.permission;
  const page =
    request.requestingUrl && request.requestingUrl !== request.origin ? request.requestingUrl : '';

  return (
    <div
      className="permission-bubble"
      ref={cardRef}
      role="dialog"
      aria-modal="false"
      aria-label={t('shell.permissionRequest')}
    >
      <header className="permission-bubble-head">
        <span className="permission-bubble-title">{label}</span>
        <button
          type="button"
          className="permission-bubble-close"
          title={t('shell.permissionDismiss')}
          aria-label={t('shell.permissionDismiss')}
          onClick={() => void api.permissionBubbleDismiss()}
        >
          <CloseOutlined aria-hidden="true" />
        </button>
      </header>
      <p className="permission-bubble-origin">{request.origin || t('shell.unknownOrigin')}</p>
      {page && <p className="permission-bubble-page">{t('shell.permissionPage', { url: page })}</p>}
      {state && state.pending > 0 && (
        <p className="permission-bubble-pending">
          {t('shell.permissionPending', { count: state.pending })}
        </p>
      )}
      <div className="permission-bubble-actions">
        <button
          id="permission-deny"
          type="button"
          onClick={() => void api.permissionRespond(request.id, false)}
        >
          {t('shell.deny')}
        </button>
        <button
          id="permission-allow"
          type="button"
          onClick={() => void api.permissionRespond(request.id, true)}
        >
          {t('shell.allow')}
        </button>
      </div>
    </div>
  );
}
