import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-PWA-1: the top bar's install button. Playwright's Chromium never fires the browser's install offer on the dev server
 * (no service worker there), so the test fires a synthetic `beforeinstallprompt` event, as Chromium would on an installable
 * site. The service worker itself and the offline page run only in the production build and are checked by hand (ticket doc).
 */
test('Install button journey', async ({ page }) => {
  await seedAuthenticatedSession(page);
  const install = page.getByRole('button', { name: 'Install the app' });
  const bell = page.getByRole('button', { name: 'Notifications' });

  await test.step('1. no install button while the browser offers nothing', async () => {
    await expect(bell).toBeVisible();
    await expect(install).toHaveCount(0);
  });

  await test.step('2. the browser offers installing: the button shows just left of the bell', async () => {
    await page.evaluate(() => {
      // The e2e tsconfig has no DOM types, so the page's globals are reached through `globalThis`.
      const w = globalThis as unknown as {
        __installPrompted?: number;
        Event: new (type: string, init?: { cancelable: boolean }) => object;
        dispatchEvent: (event: object) => void;
      };
      const offer = new w.Event('beforeinstallprompt', { cancelable: true }) as {
        prompt?: () => Promise<void>;
        userChoice?: Promise<{ outcome: string }>;
      };
      offer.prompt = () => {
        w.__installPrompted = (w.__installPrompted ?? 0) + 1;
        return Promise.resolve();
      };
      offer.userChoice = Promise.resolve({ outcome: 'accepted' });
      w.dispatchEvent(offer);
    });
    await expect(install).toBeVisible();
    const installBox = (await install.boundingBox())!;
    const bellBox = (await bell.boundingBox())!;
    expect(installBox.x + installBox.width).toBeLessThanOrEqual(bellBox.x);
    expect(
      Math.abs(installBox.y + installBox.height / 2 - (bellBox.y + bellBox.height / 2)),
    ).toBeLessThan(6);
  });

  await test.step('3. clicking it shows the browser install dialog once and the button goes away', async () => {
    await install.click();
    await expect(install).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (globalThis as unknown as { __installPrompted?: number }).__installPrompted,
      ),
    ).toBe(1);
  });

  await test.step('4. after the app is installed nothing comes back', async () => {
    await page.evaluate(() => {
      const w = globalThis as unknown as {
        Event: new (type: string) => object;
        dispatchEvent: (event: object) => void;
      };
      w.dispatchEvent(new w.Event('appinstalled'));
    });
    await expect(install).toHaveCount(0);
  });
});
