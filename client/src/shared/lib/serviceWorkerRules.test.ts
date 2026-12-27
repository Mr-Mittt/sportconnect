import { describe, expect, it } from 'vitest';
import { isAppNavigation, isBypassedPath } from './serviceWorkerRules';

const ORIGIN = 'https://yoursport.vn';
const nav = { mode: 'navigate' };

describe('serviceWorkerRules', () => {
  it('answers a page load of the app, deep links included', () => {
    expect(isAppNavigation(nav, new URL('/', ORIGIN), ORIGIN)).toBe(true);
    expect(isAppNavigation(nav, new URL('/posts/123?x=1', ORIGIN), ORIGIN)).toBe(true);
  });

  it('never answers a data request, even when the path is a page-looking one', () => {
    expect(isAppNavigation({ mode: 'cors' }, new URL('/posts/1', ORIGIN), ORIGIN)).toBe(false);
    expect(isAppNavigation({ mode: 'same-origin' }, new URL('/', ORIGIN), ORIGIN)).toBe(false);
  });

  it.each([
    '/api',
    '/api/posts/feed',
    '/api/chat/conversations/1/ws',
    '/ws',
    '/ws/info',
    '/images/a.png',
    '/internal/sync/x',
    '/dev-storage/b/k',
  ])('leaves %s to the network', (path) => {
    expect(isBypassedPath(path)).toBe(true);
    expect(isAppNavigation(nav, new URL(path, ORIGIN), ORIGIN)).toBe(false);
  });

  it('does not treat a page that only starts with the same letters as a bypassed path', () => {
    expect(isBypassedPath('/apiary')).toBe(false);
    expect(isBypassedPath('/images-of-the-day')).toBe(false);
  });

  it('ignores a page load of another origin (the sign-in page at Keycloak)', () => {
    expect(
      isAppNavigation(nav, new URL('https://auth.yoursport.vn/realms/x', ORIGIN), ORIGIN),
    ).toBe(false);
  });
});
