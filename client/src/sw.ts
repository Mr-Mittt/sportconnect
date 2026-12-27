/// <reference lib="webworker" />
// CLIENT-PWA-1: the app's service worker. Built by vite-plugin-pwa (injectManifest) into /sw.js, registered by the production build only.
// It caches nothing but the offline page and its icon (precached at install). A page load goes to the network as always; only
// when that fails (the device is offline) the offline page is shown. No API, picture or user data is ever cached.
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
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

// A new version takes over on the next load without a prompt (no "new version available" banner in this ticket).
self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
