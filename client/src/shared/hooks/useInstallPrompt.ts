import { useSyncExternalStore } from 'react';
import { canInstallApp, promptInstall, subscribeInstallPrompt } from '@/shared/lib/installPrompt';

/** CLIENT-PWA-1: whether the browser currently offers to install the app, and the call that shows its install dialog. */
export function useInstallPrompt(): { canInstall: boolean; install: () => void } {
  const canInstall = useSyncExternalStore(subscribeInstallPrompt, canInstallApp, () => false);
  return { canInstall, install: () => void promptInstall() };
}
