import { createRoot } from 'react-dom/client';
import { AppProviders, DocumentTitle } from '../i18n';
import { ToolsMenuPanel } from './ToolsMenuPanel';
import './styles.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <AppProviders>
      <DocumentTitle titleKey="page.title.toolsMenu" />
      <ToolsMenuPanel />
    </AppProviders>
  );
}
