import { seedAuthenticatedSession, pickSportPill } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * FRIEND-4: a user's name opens the user info card (cover, avatar, name, bio, sports and the friend actions). The
 * relationship comes from `GET /api/users/{id}/relationship` (U36) and the buttons are the real friend hooks, so the
 * stateful friends mock proves the card turns into the next state by itself. `Sam Ito` (a group member the caller has no
 * relationship with) and `Priya Shah` (the fixture friend, a comment author) are the two people used.
 */

test('Group members — a member name opens the card, Add friend then Cancel request, one card at a time, scroll closes it (FRIEND-4)', async ({
  page,
}) => {
  test.setTimeout(90000);
  await seedAuthenticatedSession(page, '/groups');
  await pickSportPill(page, 'Pickleball');
  await page
    .getByRole('group', { name: 'Group filter' })
    .getByRole('button', { name: /Weekend Tennis Ladder/ })
    .click();
  await page.getByRole('tab', { name: 'Members' }).click();
  const card = page.getByTestId('user-info-card');

  await test.step('1. a click opens the card with the profile and "Add friend" (not friends yet)', async () => {
    await page.getByRole('button', { name: 'Sam Ito' }).click();
    await expect(card.getByText('@samito')).toBeVisible();
    await expect(card.getByText('Doubles specialist.')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Add friend' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Chat' })).toHaveCount(0);
  });

  await test.step('2. Add friend sends the request and the card turns into "Cancel request"', async () => {
    await card.getByRole('button', { name: 'Add friend' }).click();
    await expect(card.getByRole('button', { name: 'Cancel request' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Add friend' })).toHaveCount(0);
  });

  await test.step('3. Cancel request withdraws it and the card is back to "Add friend"', async () => {
    await card.getByRole('button', { name: 'Cancel request' }).click();
    await expect(card.getByRole('button', { name: 'Add friend' })).toBeVisible();
  });

  await test.step('4. resting the mouse on another name for a second opens its card and closes the first', async () => {
    await page.getByRole('button', { name: 'Alex Chen' }).hover();
    await expect(card).toHaveCount(1);
    await expect(card.getByText('@alexchen')).toBeVisible({ timeout: 5000 });
    await expect(card.getByText('@samito')).toHaveCount(0);
  });

  await test.step('5. scrolling closes the card', async () => {
    await page.mouse.wheel(0, 300);
    await expect(card).toHaveCount(0);
  });
});

test("Home Feed — a friend's name in a comment opens the card with Chat, which opens the Friends page on that friend (FRIEND-4)", async ({
  page,
}) => {
  test.setTimeout(90000);
  await seedAuthenticatedSession(page);
  await page
    .getByRole('article')
    .filter({ hasText: 'Great match today!' })
    .getByRole('button', { name: 'View comments' })
    .click();
  const dialog = page.getByRole('dialog');

  await dialog.getByRole('button', { name: 'Priya Shah' }).first().click();
  const card = page.getByTestId('user-info-card');
  await expect(card.getByRole('button', { name: 'Chat' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Add friend' })).toHaveCount(0);

  await card.getByRole('button', { name: 'Chat' }).click();

  await expect(page).toHaveURL(/\/friends/);
  // the friend is already selected: their profile (bio) and the chat box are showing
  await expect(page.getByText('Weekend hooper, always down for pickup.')).toBeVisible();
  await expect(page.getByLabel('Message')).toBeVisible();
});
