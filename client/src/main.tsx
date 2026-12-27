import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { createAppQueryClient } from './app/queryClient';
import './app/i18n'; // CLIENT-I18N-1: side-effect import — initializes i18next before anything renders.
import './index.css';
import { router } from './router.tsx';
import { startInstallPromptCapture } from './shared/lib/installPrompt';
import { registerServiceWorker } from './shared/lib/registerServiceWorker';

// CLIENT-PWA-1: the install offer can fire before React mounts, so it is captured here; the worker registers in production only.
startInstallPromptCapture();
registerServiceWorker();

const queryClient = createAppQueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
