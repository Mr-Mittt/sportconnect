import { seedAuthenticatedSession, seedPaginatedGroupFeedOnNextLoad } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * B10 / FEED-17: a group's feed on the Groups page loads by the newest/older id cursor, like the Home feed.
 *
 * `seedPaginatedGroupFeedOnNextLoad` gives "Friday Night Football" 21 posts (ids falling from 3000): the newest 20 arrive on the first
 * request (no cursor) and the oldest one only on the second, which "Load more" sends with `topId` and `bottomId`.
 */
test('Group feed: Load more reads the next cursor page (B10/FEED-17)', async ({ page, mockSessionId }) => {
  await seedPaginatedGroupFeedOnNextLoad(mockSessionId);
  await seedAuthenticatedSession(page, '/groups');
  const groupSwitcher = page.getByRole('group', { name: 'Group filter' });

  await test.step("open the group: its newest 20 posts render from the first page, the oldest is not there yet", async () => {
    await groupSwitcher.getByRole('button', { name: /Friday Night Football/ }).click();
    await expect(page.getByText('Group post number 1 #groupcursor')).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(20);
    await expect(page.getByText('Oldest group post')).not.toBeVisible();
  });

  await test.step('Load more brings the oldest post by cursor, with nothing repeated', async () => {
    // The scroll sentinel fires the same fetch as the button and can win the race: click only while the button is still there.
    await expect(async () => {
      const loadMore = page.getByRole('button', { name: 'Load more' });
      if (await loadMore.isVisible().catch(() => false)) {
        await loadMore.click().catch(() => {});
      }
      await expect(page.getByText('Oldest group post')).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByRole('article')).toHaveCount(21);
    await expect(page.getByRole('button', { name: 'Load more' })).not.toBeVisible();
  });
});
