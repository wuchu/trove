import { createRoot } from 'react-dom/client';
import { StartPage } from './StartPage';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<StartPage />);
}
