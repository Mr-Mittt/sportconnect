import { seedAuthenticatedSession, seedEmptyUpcomingMatchesOnNextLoad } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-MOBILE-SUPPORT-2 at 375px: the sport pill row gives way to an icon-only dropdown beside the title, and the
 * Friends rail becomes one picker with the right rail and Achievements hidden. Safari's zoom itself cannot be proved
 * here (real iOS only); the viewport meta is pinned by `viewportMeta.test.ts`.
 */
test.use({ viewport: { width: 375, height: 800 } });

test('Home — the sport dropdown beside the title replaces the pill row and filters the feed', async ({
  page,
}) => {
  await seedAuthenticatedSession(page, '/');

  await expect(page.getByRole('group', { name: 'Sport filter' })).toBeHidden();
  await expect(page.getByRole('article')).toHaveCount(2); // Badminton, the first sport

  await page.getByRole('button', { name: 'Choose sport' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Pickleball' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('article')).toContainText('Priya Shah');
});

test('Friends — one picker holds the rail, picking a friend shows the profile and opens the chat in a dialog, the extras stay hidden', async ({
  page,
}) => {
  await seedAuthenticatedSession(page, '/friends');

  await expect(page.getByRole('region', { name: 'Upcoming matches' })).toBeHidden();
  await page.getByRole('button', { name: 'Choose a friend' }).click();
  const picker = page.getByRole('dialog');
  await picker.getByLabel('Search friends').fill('priya');
  await picker.getByRole('region', { name: 'Friends' }).getByText('Priya Shah').click();

  await expect(picker).toBeHidden(); // the picker closed on selection
  await expect(page.getByRole('button', { name: 'Choose a friend' })).toContainText('Priya Shah');
  await expect(page.getByText('Weekend hooper, always down for pickup.')).toBeVisible();

  // CLIENT-MOBILE-SUPPORT-4: the chat opens from a button, in a dialog that fits the screen.
  await expect(page.getByLabel('Message')).toBeHidden();
  await page.getByRole('button', { name: 'Open chat' }).click();
  const chat = page.getByRole('dialog', { name: 'Priya Shah' });
  const composer = chat.getByLabel('Message');
  await expect(composer).toBeVisible();
  const box = await composer.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(800);
  await chat.getByRole('button', { name: 'Close' }).click();
  await expect(chat).toBeHidden();
});

test('Home — a dialog opened from an anchored page is centered in the viewport', async ({ page, mockSessionId }) => {
  await seedEmptyUpcomingMatchesOnNextLoad(mockSessionId);
  await seedAuthenticatedSession(page, '/');

  await page.getByRole('button', { name: 'Join a match' }).click();
  const dialog = page.getByRole('dialog', { name: 'Discover today session' });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(Math.abs(box!.y + box!.height / 2 - 400)).toBeLessThanOrEqual(2); // viewport height 800
  expect(Math.abs(box!.x + box!.width / 2 - 187.5)).toBeLessThanOrEqual(2); // viewport width 375
});
