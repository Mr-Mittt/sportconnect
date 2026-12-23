/**
 * Dev only: picture uploads and pictures on a phone over Tailscale (`infra/documentation/DEV_PHONE_TESTING_TAILSCALE.md`).
 *
 * The server hands out object-store URLs built on MinIO's own address (`http://localhost:9000/...`: the presigned upload URL,
 * signed read URLs, the public bucket's URLs). On the PC that works; on a phone `localhost` is the phone itself, and an `https`
 * page may not call plain `http` anyway. So when the page is not on `localhost`, a `localhost:9000` URL in an API answer is
 * rewritten to the page's own origin under `/dev-storage`, which Vite proxies to MinIO with the Host kept (`vite.config.ts`),
 * so the signature, which covers the host, still matches. No server setting and no extra `tailscale serve` rule is needed.
 * Never active in a production build (`import.meta.env.DEV`) or on `localhost`.
 */

const STORAGE_ORIGIN = 'http://localhost:9000/';

/** The path Vite proxies to MinIO (kept in step with `vite.config.ts`). */
export const DEV_STORAGE_PROXY_PREFIX = '/dev-storage/';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** True when the rewrite applies: a dev build opened from a host other than the PC's own. */
export function devStorageProxyActive(hostname: string = window.location.hostname, dev: boolean = import.meta.env.DEV): boolean {
  return dev && !LOCAL_HOSTS.has(hostname);
}

/** `http://localhost:9000/bucket/key?...` becomes `/dev-storage/bucket/key?...`; any other text is returned as it is. */
export function rewriteDevStorageUrl(value: string): string {
  return value.startsWith(STORAGE_ORIGIN) ? DEV_STORAGE_PROXY_PREFIX + value.slice(STORAGE_ORIGIN.length) : value;
}

/** Rewrites every string of a parsed JSON answer (objects and arrays are walked; other values are returned as they are). */
export function rewriteDevStorageUrls<T>(value: T): T {
  if (typeof value === 'string') return rewriteDevStorageUrl(value) as T;
  if (Array.isArray(value)) return value.map((item) => rewriteDevStorageUrls(item)) as T;
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = rewriteDevStorageUrls(item);
    return out as T;
  }
  return value;
}
