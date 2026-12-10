import { seedAuthenticatedSession, seedPaginatedFeedOnNextLoad } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * B10 / FEED-17: the profile Posts tab loads its posts by the newest/older id cursor, like the Home feed.
 *
 * `seedPaginatedFeedOnNextLoad` gives Jordan Lee 21 own posts (ids falling from 2000): the 20 newest are Badminton (the pill the page
 * opens on) and the 21st, only reachable on the second cursor page, is Pickleball. The pill filters on the client, so the Pickleball
 * view is empty until "Load more" sends `topId` and `bottomId` and the mock server answers with the older page.
 */
test('Profile posts: Load more reads the next cursor page (B10/FEED-17)', async ({ page, mockSessionId }) => {
  await seedPaginatedFeedOnNextLoad(mockSessionId);
  // HF-31: an empty Pickleball view puts the scroll sentinel on screen, which fetches the older page at once; on a fast machine it
  // answered before the "still empty" check ran. The older page's request (the one with a cursor) is held until that check is done.
  let releaseOlderPage: () => void = () => {};
  const olderPageHeld = new Promise<void>((resolve) => {
    releaseOlderPage = resolve;
  });
  await page.route(/\/api\/posts[^?]*\?.*bottomId=/, async (route) => {
    await olderPageHeld;
    await route.continue();
  });
  await seedAuthenticatedSession(page, '/profile');

  await test.step('the newest 20 (Badminton) render from the first page', async () => {
    await expect(page.getByRole('article')).toHaveCount(20);
  });

  await test.step('Pickleball: empty until the older page is loaded by cursor', async () => {
    await page.getByRole('button', { name: 'Pickleball', exact: true }).click();
    await expect(page.getByText('Pickup game this weekend')).not.toBeVisible();
    releaseOlderPage();

    // The scroll sentinel fires the same fetch as the button and can win the race: click only while the button is still there.
    await expect(async () => {
      const loadMore = page.getByRole('button', { name: 'Load more' });
      if (await loadMore.isVisible().catch(() => false)) {
        await loadMore.click().catch(() => {});
      }
      await expect(page.getByText('Pickup game this weekend')).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByRole('article')).toHaveCount(1);
  });

  await test.step('back on Badminton: the same 20, none repeated by the second page', async () => {
    await page.getByRole('button', { name: 'Badminton', exact: true }).click();
    await expect(page.getByRole('article')).toHaveCount(20);
  });
});
