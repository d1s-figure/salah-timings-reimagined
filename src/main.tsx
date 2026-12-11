import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/jetbrains-mono';
import './styles/tokens.css';
import './styles/app.css';
import { APP_CONFIG } from './config/appConfig';
import { defaultSplashController } from './pwa/splashController';
import { SettingsProvider } from './state/SettingsContext';
import App from './App';

defaultSplashController.mountLaunchSplash();

// Restore deep-linked SPA path redirected by GitHub Pages 404.html fallback
try {
  const redirectTarget = sessionStorage.getItem('salah-spa-redirect');
  if (redirectTarget) {
    sessionStorage.removeItem('salah-spa-redirect');
    if (redirectTarget.startsWith(APP_CONFIG.basePath)) {
      window.history.replaceState(null, '', redirectTarget);
    }
  }
} catch {
  // Ignore sessionStorage restrictions
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
  },
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root mount element #root was not found.');
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <App />
      </SettingsProvider>
    </QueryClientProvider>
  </StrictMode>,
);
