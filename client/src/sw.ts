/// <reference lib="webworker" />
// CLIENT-PWA-1: the app's service worker. Built by vite-plugin-pwa (injectManifest) into /sw.js, registered by the production build only.
// It caches nothing but the offline page and its icon (precached at install). A page load goes to the network as always; only
// when that fails (the device is offline) the offline page is shown. No API, picture or user data is ever cached.
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import i18next from 'i18next';
import { initPushI18n } from '@/features/notifications/push/pushI18n';
import { handleNotificationClick, handlePush, type AppWindow } from '@/features/notifications/push/pushWorker';
import { isAppNavigation } from '@/shared/lib/serviceWorkerRules';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  ({ request, url }) => isAppNavigation(request, url, self.location.origin),
  async ({ request }) => {
    try {
      return await fetch(request);
    } catch {
      return (await matchPrecache('/offline.html')) ?? Response.error();
    }
  },
);

// CLIENT-PWA-2 (NTF-10's web push): a push shows a notification written here, in the payload's language; a tap hands the target to the app.
// The decisions live in pushWorker.ts (unit-tested with fakes); this only wires the worker's own objects into them.
const i18nReady = initPushI18n();

self.addEventListener('push', (event) => {
  event.waitUntil(
    handlePush(() => event.data?.json(), {
      setLanguage: async (language) => {
        await i18nReady;
        await i18next.changeLanguage(language);
      },
      show: (spec) => self.registration.showNotification(spec.title, spec.options),
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    handleNotificationClick(event.notification.data, {
      listWindows: async () =>
        (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) as unknown as AppWindow[],
      openWindow: (url) => self.clients.openWindow(url),
    }),
  );
});

// A new version takes over on the next load without a prompt (no "new version available" banner in this ticket).
self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
