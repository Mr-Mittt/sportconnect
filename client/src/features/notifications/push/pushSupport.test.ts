import { describe, expect, it } from 'vitest';
import { detectPushSupport, type PushEnvironment } from './pushSupport';

const desktop: PushEnvironment = {
  userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130',
  platform: 'Win32',
  maxTouchPoints: 0,
  isStandalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
};
const iphoneTab: PushEnvironment = {
  ...desktop,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Safari/604.1',
  platform: 'iPhone',
  hasPushManager: false,
  hasNotification: false,
};

describe('detectPushSupport', () => {
  it('a browser with service workers, push and notifications is supported', () => {
    expect(detectPushSupport(desktop)).toBe('supported');
  });

  it('an iPhone tab needs the app installed first', () => {
    expect(detectPushSupport(iphoneTab)).toBe('ios-install');
  });

  it('an iPad that calls itself a Mac counts as iOS', () => {
    expect(
      detectPushSupport({
        ...iphoneTab,
        userAgent: 'Mozilla/5.0 (Macintosh)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe('ios-install');
  });

  it('an installed iPhone app that still has no push is unsupported, not "install"', () => {
    expect(detectPushSupport({ ...iphoneTab, isStandalone: true })).toBe('unsupported');
  });

  it('an installed iPhone app with push is supported', () => {
    expect(
      detectPushSupport({
        ...iphoneTab,
        isStandalone: true,
        hasPushManager: true,
        hasNotification: true,
      }),
    ).toBe('supported');
  });

  it('an old desktop browser is unsupported', () => {
    expect(detectPushSupport({ ...desktop, hasPushManager: false })).toBe('unsupported');
  });
});
