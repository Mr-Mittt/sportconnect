import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SHARE-1: shared session and board links. A signed-out visitor reads them in the public shell (no redirect to
 * /login), every action asks them to sign in, and a signed-in user gets Home with the item over it. The post link is in
 * post-deep-link.spec.ts.
 */

test('a signed-out visitor reads a shared session, and Join asks them to sign in', async ({ page }) => {
  await page.goto('/sessions/1');

  await expect(page).toHaveURL('/sessions/1');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Sunday pickup run' })).toBeVisible();
  // The discussion is members-only: it says so instead of the thread.
  await expect(dialog.getByText('Sign in to see this.')).toBeVisible();

  await dialog.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText('Login required')).toBeVisible();
});

test('an unknown session is the neutral not-available page', async ({ page }) => {
  await page.goto('/sessions/987654');
  await expect(page.getByTestId('shared-unavailable')).toBeVisible();
  await expect(page.getByText('This session is not available')).toBeVisible();
});

test('a signed-out visitor reads a region board with both Players and Pairs pills', async ({ page }) => {
  await page.goto('/leaderboards/regions/101?sportId=3&countryId=1');

  await expect(page).toHaveURL(/\/leaderboards\/regions\/101/);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Players' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Pairs' })).toBeVisible();
});

test('a board link with no sport is the neutral not-available page', async ({ page }) => {
  await page.goto('/leaderboards/countries/1');
  await expect(page.getByText('This leaderboard is not available')).toBeVisible();
});

test('a signed-in user opening a shared session link sees it over Home', async ({ page }) => {
  await seedAuthenticatedSession(page);
  await page.goto('/sessions/1');

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Sunday pickup run' })).toBeVisible();
  await expect(page.getByText('Login required')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL('/');
});
