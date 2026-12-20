import { Fragment, useEffect, useState, type ReactNode } from 'react';
import {
  AimOutlined,
  CheckOutlined,
  SearchOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';
import type { ToolsMenuItemIcon, ToolsMenuSnapshot } from '../bridge/types';

const api = window.desktop;

function iconFor(icon: ToolsMenuItemIcon): ReactNode {
  switch (icon) {
    case 'search':
      return <SearchOutlined aria-hidden="true" />;
    case 'zoom-out':
      return <ZoomOutOutlined aria-hidden="true" />;
    case 'zoom-in':
      return <ZoomInOutlined aria-hidden="true" />;
    case 'reset':
      return <AimOutlined aria-hidden="true" />;
    case 'check':
      return <CheckOutlined aria-hidden="true" />;
    default:
      return null;
  }
}

export function ToolsMenuPanel() {
  const [snapshot, setSnapshot] = useState<ToolsMenuSnapshot | null>(null);

  useEffect(() => {
    const offSnapshot = api.onToolsMenuSnapshot(setSnapshot);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') void api.toolsMenuAction({ type: 'close' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      offSnapshot();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  if (!snapshot) return null;

  return (
    <div className="tools-menu-panel" role="menu">
      {snapshot.items.map((item) => (
        <Fragment key={item.key}>
          {item.dividerBefore && <div className="tools-menu-divider" role="separator" />}
          <button
            type="button"
            role="menuitem"
            className={`tools-menu-row${item.disabled ? ' disabled' : ''}`}
            disabled={item.disabled}
            aria-checked={item.checked === undefined ? undefined : Boolean(item.checked)}
            onClick={() => void api.toolsMenuAction({ type: 'select', key: item.key })}
          >
            <span className="tools-menu-icon">
              {item.checked ? <CheckOutlined aria-hidden="true" /> : iconFor(item.icon)}
            </span>
            <span className="tools-menu-label">{item.label}</span>
            {item.shortcut && <span className="tools-menu-shortcut">{item.shortcut}</span>}
          </button>
        </Fragment>
      ))}
    </div>
  );
}
