import type { Page } from '@playwright/test';
import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-PWA-2: web push from Account Settings, and what a tapped push opens. The e2e run registers no service worker (the dev server
 * never does), so the section is hidden by default; the specs below add a fake worker registration, push manager and Notification to
 * the page before it loads. The mock handlers (e2e/mocks/handlers/notifications.ts) mirror NTF-10's PushSubscriptionController.
 * What these cannot show is a real push reaching the real worker: that is the preview check in the ticket's summary.
 */

/** Gives the page a service worker registration with a fake push manager, before any script of the app runs. */
async function installFakePush(
  page: Page,
  endpoint = 'https://fcm.googleapis.com/fcm/send/e2e-device',
): Promise<void> {
  await page.addInitScript((deviceEndpoint: string) => {
    const state: { sub: unknown } = { sub: null };
    const key = new Uint8Array([1, 2, 3, 4]).buffer;
    const pushManager = {
      getSubscription: async () => state.sub,
      subscribe: async () => {
        state.sub = {
          endpoint: deviceEndpoint,
          options: { applicationServerKey: key },
          toJSON: () => ({
            endpoint: deviceEndpoint,
            keys: { p256dh: 'p256dh-e2e', auth: 'auth-e2e' },
          }),
          unsubscribe: async () => {
            state.sub = null;
            return true;
          },
        };
        return state.sub;
      },
    };
    const registration = { pushManager };
    const listeners: ((event: { data: unknown }) => void)[] = [];
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: async () => registration,
        ready: Promise.resolve(registration),
        addEventListener: (_type: string, fn: (event: { data: unknown }) => void) =>
          listeners.push(fn),
        removeEventListener: () => undefined,
      },
    });
    (globalThis as unknown as { __swMessage: (data: unknown) => void }).__swMessage = (data) =>
      listeners.forEach((fn) => fn({ data }));
    (globalThis as unknown as { PushManager: unknown }).PushManager = function PushManager() {};
    const fakeNotification = {
      permission: 'default',
      requestPermission: async () => {
        fakeNotification.permission = 'granted';
        return 'granted';
      },
    };
    (globalThis as unknown as { Notification: unknown }).Notification = fakeNotification;
  }, endpoint);
}

async function openAccountSettings(page: Page) {
  await page.getByRole('button', { name: 'Your account' }).click();
  await page.getByRole('menuitem', { name: 'Account settings' }).click();
  return page.getByRole('dialog', { name: 'Account settings' });
}

test('the Notifications section is not offered where no service worker is registered', async ({
  page,
}) => {
  await seedAuthenticatedSession(page, '/profile');
  const dialog = await openAccountSettings(page);
  await expect(dialog.getByRole('button', { name: 'Change password' })).toBeVisible();
  await expect(dialog.getByRole('switch', { name: 'Notifications on this device' })).toHaveCount(0);
});

test('turning the switch on registers this device with its language, and turning it off removes it', async ({
  page,
}) => {
  await installFakePush(page);
  await seedAuthenticatedSession(page, '/profile');
  const dialog = await openAccountSettings(page);
  const toggle = dialog.getByRole('switch', { name: 'Notifications on this device' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');

  const registered = page.waitForRequest(
    (request) =>
      request.method() === 'PUT' && request.url().includes('/api/notifications/push-subscriptions'),
  );
  await toggle.click();
  expect((await registered).postDataJSON()).toEqual({
    endpoint: 'https://fcm.googleapis.com/fcm/send/e2e-device',
    keys: { p256dh: 'p256dh-e2e', auth: 'auth-e2e' },
    locale: 'en',
  });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  const removed = page.waitForRequest(
    (request) =>
      request.method() === 'DELETE' &&
      request.url().includes('/api/notifications/push-subscriptions'),
  );
  await toggle.click();
  expect(new URL((await removed).url()).searchParams.get('endpoint')).toBe(
    'https://fcm.googleapis.com/fcm/send/e2e-device',
  );
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
});

test("a push service the server refuses leaves the switch off and says so in the app's own words", async ({
  page,
}) => {
  await installFakePush(page, 'https://blocked.example/push/1');
  await seedAuthenticatedSession(page, '/profile');
  const dialog = await openAccountSettings(page);
  const toggle = dialog.getByRole('switch', { name: 'Notifications on this device' });

  await toggle.click();

  await expect(
    dialog.getByRole('alert').filter({ hasText: 'can’t receive notifications' }),
  ).toHaveText('This device’s browser can’t receive notifications from this app.');
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
});

test('a tap that started a new window opens the session over the page and cleans the URL', async ({
  page,
}) => {
  await seedAuthenticatedSession(page);
  await page.goto(
    '/?pushOpen=1&pushType=session.comment.created&pushEntityType=SESSION&pushEntityId=1',
  );

  await expect(page.getByRole('dialog', { name: 'Sunday pickup run' })).toBeVisible();
  await expect(page).toHaveURL(/^http:\/\/localhost:5174\/$/);
});

test('a tap on a window that is already open arrives as a message from the worker and opens the session', async ({
  page,
}) => {
  await installFakePush(page);
  await seedAuthenticatedSession(page);
  await expect(page.getByRole('dialog', { name: 'Sunday pickup run' })).toHaveCount(0);

  await page.evaluate(() =>
    (globalThis as unknown as { __swMessage: (data: unknown) => void }).__swMessage({
      kind: 'push-open',
      target: {
        notificationId: 1,
        type: 'session.comment.created',
        entityType: 'SESSION',
        entityId: '1',
      },
    }),
  );

  await expect(page.getByRole('dialog', { name: 'Sunday pickup run' })).toBeVisible();
});

test('signing out removes this device first, so the next person to sign in here is not registered', async ({
  page,
}) => {
  await installFakePush(page);
  await seedAuthenticatedSession(page, '/profile');
  const dialog = await openAccountSettings(page);
  const toggle = dialog.getByRole('switch', { name: 'Notifications on this device' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: 'Close' }).click();

  const removed = page.waitForRequest(
    (request) =>
      request.method() === 'DELETE' &&
      request.url().includes('/api/notifications/push-subscriptions'),
  );
  await page.getByRole('button', { name: 'Your account' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();

  expect(new URL((await removed).url()).searchParams.get('endpoint')).toBe(
    'https://fcm.googleapis.com/fcm/send/e2e-device',
  );
  await expect(page.getByRole('heading', { name: 'Keycloak sign-in' })).toBeVisible();
});
