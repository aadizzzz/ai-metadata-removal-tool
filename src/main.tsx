import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './guides.css';
import { startMonitoring } from './monitoring';
import App from './App';

startMonitoring();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/sw.js').catch(console.warn);
