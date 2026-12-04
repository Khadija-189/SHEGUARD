import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import AnalyticsRouteTracker from './components/common/AnalyticsRouteTracker';
import App from './App';
import './index.css';
import { initTheme } from './design/theme';
import { AuthProvider } from './store/AuthContext';
import SplashDismiss from './components/layout/SplashDismiss';
import { startSyncService } from './services/syncService';
import { startOutboxSync } from './services/sosAlertService';

initTheme();
const root = document.getElementById('root');
if (!root) throw new Error('Root element not found');

// A prerendered Public_Site page is only valid for its own path. Any other path reached through the
// SPA fallback (e.g. /dashboard served from the prerendered /index.html) starts from a clean shell.
const prerendered = root.dataset.prerender;
if (prerendered !== undefined) {
  const here = window.location.pathname.replace(/\/+$/, '') || '/';
  if (here !== prerendered) {
    root.replaceChildren();
    document.head.querySelectorAll('[data-seo]').forEach((n) => n.remove());
  }
  delete root.dataset.prerender;
}
// Register the Service_Worker in production builds only.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline support is an enhancement; ignore registration failures.
    });
  });
}

// Process the Sync_Queue on start and whenever connectivity returns (sends only when signed in and the backend database is configured).
startSyncService();
// Send an SOS that was saved without a connection: on start, when the connection returns and when the app is shown again.
startOutboxSync();
createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <SplashDismiss />
        <AnalyticsRouteTracker />
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
