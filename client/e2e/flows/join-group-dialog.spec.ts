import { seedAuthenticatedSession, seedZeroSportProfilesOnNextLoad } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-GROUP-DISCOVERY-1: the Join Group dialog on the suggested-groups endpoint (B26). It opens on the suggestions (the same cards as the
 * "Groups you may want to join" section), searches by name, filters by Country and Region (prefilled with the user's own: the default test
 * profile has none, so the place starts empty here) and a Sport dropdown of every active sport in the first slot of the same row, and "Ask to join"
 * is the join request, after a check that the user has an active profile for the group's sport. The mock serves the same
 * 12 Badminton groups (the first six in Hanoi, the rest in Ho Chi Minh City) and 2 Pickleball groups as the page section.
 */

async function openDialog(page: import('@playwright/test').Page) {
  await seedAuthenticatedSession(page, '/groups');
  await page.getByRole('button', { name: 'Join Group' }).click();
  return page.getByRole('dialog', { name: 'Join a group' });
}

test('opens on the suggestions: the heading, the active sport’s groups as cards, Load more', async ({
  page,
}) => {
  const dialog = await openDialog(page);

  await expect(dialog.getByText('Groups you may want to join')).toHaveCount(0); // the dialog has no title over the list
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(10);
  await expect(dialog.getByRole('article').first()).toContainText('Harbour Smashers');
  await expect(dialog.getByRole('article').first()).toContainText('Vietnam - Hanoi');
  await expect(dialog.getByRole('article').first()).toContainText(
    'Two spots open for Thursday doubles!',
  );

  await dialog.getByRole('button', { name: 'Load more' }).click();
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(12);
});

test('searching by name replaces the suggestions with the matches', async ({ page }) => {
  const dialog = await openDialog(page);
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(10);

  await dialog.getByLabel('Search groups').fill('smash');
  await dialog.getByRole('button', { name: 'Search' }).click();

  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(1);
  await expect(dialog.getByRole('heading', { name: 'Harbour Smashers' })).toBeVisible();

  await dialog.getByLabel('Search groups').fill('zzz nothing');
  await dialog.getByRole('button', { name: 'Search' }).click();
  await expect(dialog.getByText('No groups found.')).toBeVisible();
});

test('the Country and Region filter narrows the list: a region only shows its groups, clearing widens it again', async ({
  page,
}) => {
  const dialog = await openDialog(page);
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(10);

  await dialog.getByLabel('Country').selectOption({ label: 'Vietnam' });
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(10); // every Badminton group is in Vietnam
  await dialog.getByLabel('Region').selectOption({ label: 'Hanoi' });
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(6);
  await expect(dialog.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  await expect(dialog.getByRole('article').filter({ hasText: 'Vietnam - Hanoi' })).toHaveCount(6);

  await dialog.getByLabel('Region').selectOption({ label: 'Ho Chi Minh City' });
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(6);
  await expect(dialog.getByRole('heading', { name: 'Harbour Smashers' })).toHaveCount(0);

  await dialog.getByLabel('Country').selectOption('');
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(10);
});

test('the Sport dropdown lists every active sport, shares the row of Country and Region, and filters', async ({
  page,
}) => {
  const dialog = await openDialog(page);
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(10);

  const sport = dialog.getByLabel('Sport', { exact: true });
  await expect(sport).toHaveValue('badminton'); // the page's active sport is seeded
  await expect(sport.locator('option')).toHaveText(['All sports', 'Badminton', 'Pickleball']);
  // one row: the Sport select, then Country, then Region, side by side
  const [sportBox, countryBox, regionBox] = await Promise.all(
    [sport, dialog.getByLabel('Country'), dialog.getByLabel('Region')].map((locator) =>
      locator.boundingBox(),
    ),
  );
  expect(Math.abs(sportBox!.y - countryBox!.y)).toBeLessThan(2);
  expect(Math.abs(countryBox!.y - regionBox!.y)).toBeLessThan(2);
  expect(sportBox!.x).toBeLessThan(countryBox!.x);
  expect(countryBox!.x).toBeLessThan(regionBox!.x);

  await sport.selectOption('pickleball');
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(2);
  await expect(dialog.getByRole('heading', { name: 'Paddle Pals' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Dink Dynasty' })).toBeVisible();

  await sport.selectOption({ label: 'All sports' });
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(10);
  await expect(dialog.getByRole('button', { name: 'Load more' })).toBeVisible();
});

test('the dialog is as wide as the post dialog (35rem)', async ({ page }) => {
  const dialog = await openDialog(page);
  const box = await dialog.boundingBox();
  expect(box!.width).toBeGreaterThan(540);
  expect(box!.width).toBeLessThanOrEqual(560.5);
});

test('Ask to join a group of a sport the user has no profile for adds the sport first: the intro, then the add-sport form, no request yet', async ({
  page,
  mockSessionId,
}) => {
  await seedZeroSportProfilesOnNextLoad(mockSessionId);
  let requested = false;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/groups/join-requests'))
      requested = true;
  });
  await seedAuthenticatedSession(page, '/groups');
  await page.getByRole('button', { name: 'Join Group' }).click();
  const dialog = page.getByRole('dialog', { name: 'Join a group' });

  await dialog.getByRole('button', { name: 'Ask to join Harbour Smashers' }).click();

  const intro = page.getByRole('dialog', { name: 'Add this sport to your profile?' });
  await expect(intro).toContainText('asking to join will first add this sport to your profile');
  await intro.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('dialog', { name: 'Add a sport' })).toBeVisible();
  // nothing was requested yet: the add-sport form comes first
  expect(requested).toBe(false);
});

test('Ask to join sends the request: the card leaves the dialog’s list and the request shows under Join requests', async ({
  page,
}) => {
  const dialog = await openDialog(page);

  await dialog.getByRole('button', { name: 'Ask to join Harbour Smashers' }).click();

  await expect(dialog.getByRole('heading', { name: 'Harbour Smashers' })).toHaveCount(0);
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(10); // the next group moved up
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(
    page.getByRole('region', { name: 'Join requests' }).getByText('Harbour Smashers'),
  ).toBeVisible();
});
