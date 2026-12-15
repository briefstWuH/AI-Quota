import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { shouldRegisterServiceWorker } from './utils/authDiagnostics.ts';
import { debugLog } from './utils/debugLog.ts';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (shouldRegisterServiceWorker(window.location.hostname)) {
    try {
      registerSW({
        immediate: true,
        onRegisteredSW(swUrl) {
          debugLog.log('debug', 'runtime', 'PWA Service Worker registriert', { swUrl });
        },
        onRegisterError(error) {
          debugLog.log('warn', 'runtime', 'PWA Service Worker konnte nicht registriert werden', {
            reason: error instanceof Error ? error.message : String(error),
          });
        },
      });
    } catch (error) {
      debugLog.log('warn', 'runtime', 'PWA Service Worker Registrierung übersprungen', {
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  } else {
    debugLog.log(
      'info',
      'runtime',
      'PWA Service Worker in Android-WebView übersprungen (erst im Chrome-Browser aktiv)',
      { hostname: window.location.hostname },
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
