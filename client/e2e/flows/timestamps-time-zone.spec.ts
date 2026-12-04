import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * C13 slice 1. The e2e config sets no time zone, so the rest of the suite runs in the host's zone: UTC in CI, where a time with no zone and the same time with
 * a `Z` are the same moment, so it cannot see the bug this guards: the API used to write times as
 * "2026-11-13T07:15:49.68" (no zone), a browser reads that as LOCAL time, and a post made just now showed as
 * 7 hours old to anyone in UTC+7 (Vietnam). The server now writes every time as an instant ("...Z"); the mock server
 * stamps new posts the same way (`new Date().toISOString()`), so this runs the real client against the real wire format.
 */
test.use({ timezoneId: 'Asia/Ho_Chi_Minh' });

test('a post made just now reads "just now" for a viewer in UTC+7, not 7 hours old', async ({ page }) => {
  await seedAuthenticatedSession(page);

  await test.step('the browser really is in UTC+7, where a zone-less time and a Z time are 7 hours apart', async () => {
    const [offsetMinutes, gapMs] = await page.evaluate(() => [
      new Date('2026-07-06T12:00:00').getTimezoneOffset(),
      new Date('2026-07-06T12:00:00Z').getTime() - new Date('2026-07-06T12:00:00').getTime(),
    ]);
    expect(offsetMinutes).toBe(-420);
    expect(gapMs).toBe(7 * 60 * 60 * 1000);
  });

  await test.step('a new post shows "just now"', async () => {
    await page.getByLabel('Create a post').fill('Posted from Ho Chi Minh City');
    await page.getByRole('button', { name: 'Post', exact: true }).click();

    const first = page.getByRole('article').first();
    await expect(first).toContainText('Posted from Ho Chi Minh City');
    await expect(first).toContainText('just now');
    await expect(first).not.toContainText('7h ago');
  });
});
