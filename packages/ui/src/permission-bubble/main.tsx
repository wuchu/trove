import { createRoot } from 'react-dom/client';
import { AppProviders } from '../i18n';
import { PermissionBubble } from './PermissionBubble';
import './styles.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <AppProviders>
      <PermissionBubble />
    </AppProviders>
  );
}
