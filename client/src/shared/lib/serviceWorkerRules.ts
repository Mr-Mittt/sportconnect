/**
 * CLIENT-PWA-1: which requests the service worker may answer. It only ever steps in for a page load (a navigation) to this
 * app's own pages, and then only to show the offline page when the network is down. Everything the app loads for data
 * (`/api`, the chat and STOMP sockets, pictures, the dev storage proxy) and anything the server handles itself
 * (`/internal`) is never touched, so the worker can never serve a stale or private response.
 */
export const SERVICE_WORKER_BYPASS_PATHS = [
  '/api',
  '/ws',
  '/images',
  '/internal',
  '/dev-storage',
] as const;

export function isBypassedPath(pathname: string): boolean {
  return SERVICE_WORKER_BYPASS_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** True for a page load of one of this app's own pages: the only request the worker answers (with the offline page when offline). */
export function isAppNavigation(request: { mode: string }, url: URL, appOrigin: string): boolean {
  return request.mode === 'navigate' && url.origin === appOrigin && !isBypassedPath(url.pathname);
}
