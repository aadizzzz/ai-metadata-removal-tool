import './guides.css';
import { startMonitoring } from './monitoring';

try {
  const theme = localStorage.getItem('puremeta-theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {
  // The stylesheet follows the system preference when storage is unavailable.
}

startMonitoring();
