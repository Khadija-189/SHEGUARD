import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';
import { startSyncService } from './services/syncService';

const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

// Register the Service_Worker in production builds only.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline support is an enhancement; ignore registration failures.
    });
  });
}

// Process the Sync_Queue on start and whenever connectivity returns (no-op without VITE_SYNC_ENDPOINT).
startSyncService();
createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
