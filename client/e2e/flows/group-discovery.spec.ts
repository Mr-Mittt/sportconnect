import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-GROUP-DISCOVERY-1: "Groups you may want to join", the last section of the Groups page's All groups state. The mock
 * (`GET /api/groups/suggested`) serves 12 Badminton groups (the test user's first sport; the first two have an active broadcast) and
 * 2 Pickleball groups, 10 per page, and stops suggesting a group once the caller has a pending request to it.
 */

const SECTION = 'Groups you may want to join';

test('lists the active sport’s suggested groups, the newest broadcast first, below Join requests', async ({ page }) => {
  await seedAuthenticatedSession(page, '/groups');
  const section = page.getByRole('region', { name: SECTION });

  await expect(section.getByRole('heading', { level: 3 })).toHaveCount(10);
  // The title is a centered hint, not a heading.
  await expect(section.getByRole('heading', { name: SECTION })).toHaveCount(0);
  const hintBox = await section.getByText(SECTION, { exact: true }).boundingBox();
  const sectionBox = await section.boundingBox();
  expect(Math.abs(hintBox!.x + hintBox!.width / 2 - (sectionBox!.x + sectionBox!.width / 2))).toBeLessThan(4);
  const first = section.getByRole('article').first();
  await expect(first.getByRole('heading', { name: 'Harbour Smashers' })).toBeVisible();
  await expect(first).toContainText('Vietnam - Hanoi');
  await expect(first).toContainText('5 members');
  await expect(first).toContainText('Two spots open for Thursday doubles!');
  await expect(first).not.toContainText('Broadcast from');
  await expect(section.getByRole('article').nth(2)).not.toContainText('Two spots open');
  await expect(section.getByRole('button', { name: /^Ask to join / })).toHaveCount(10);
  // The member count and Ask to join share a line: the button is inside the count's row.
  await expect(first.getByText('5 members').locator('..').getByRole('button', { name: 'Ask to join Harbour Smashers' })).toBeVisible();
  // Another sport's groups are not in the Badminton list.
  await expect(section.getByRole('heading', { name: 'Paddle Pals' })).toHaveCount(0);
});

test('Load more adds the second page, then the button goes away', async ({ page }) => {
  await seedAuthenticatedSession(page, '/groups');
  const section = page.getByRole('region', { name: SECTION });
  await expect(section.getByRole('heading', { level: 3 })).toHaveCount(10);

  await section.getByRole('button', { name: 'Load more' }).click();

  await expect(section.getByRole('heading', { level: 3 })).toHaveCount(12);
  await expect(section.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});

test('Ask to join sends a request: the card leaves the list and the request shows under Join requests', async ({
  page,
}) => {
  await seedAuthenticatedSession(page, '/groups');
  const section = page.getByRole('region', { name: SECTION });

  await section.getByRole('button', { name: 'Ask to join Harbour Smashers' }).click();

  await expect(section.getByRole('heading', { name: 'Harbour Smashers' })).toHaveCount(0);
  await expect(section.getByRole('heading', { level: 3 })).toHaveCount(10);
  await expect(
    page.getByRole('region', { name: 'Join requests' }).getByText('Harbour Smashers'),
  ).toBeVisible();
});

test('switching the sport pill switches the suggestions to that sport', async ({ page }) => {
  await seedAuthenticatedSession(page, '/groups');
  await expect(
    page.getByRole('region', { name: SECTION }).getByRole('heading', { name: 'Harbour Smashers' }),
  ).toBeVisible();

  await pickSportPill(page, 'Pickleball');

  const section = page.getByRole('region', { name: SECTION });
  await expect(section.getByRole('heading', { level: 3 })).toHaveCount(2);
  await expect(section.getByRole('heading', { name: 'Paddle Pals' })).toBeVisible();
  // The place line: country - region, or the country alone when the region is not in the reference data (Singapore).
  await expect(section.getByRole('article').filter({ hasText: 'Paddle Pals' })).toContainText('Vietnam - Ho Chi Minh City');
  await expect(section.getByRole('article').filter({ hasText: 'Dink Dynasty' })).toContainText('Singapore');
  await expect(section.getByRole('heading', { name: 'Harbour Smashers' })).toHaveCount(0);
  await expect(section.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});
