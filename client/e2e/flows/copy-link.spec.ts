import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SHARE-2: Copy link on a post card, the post window, the session detail menu and the board window; and our own
 * link in a comment opens the item in place. Desktop Chromium has no touch pointer, so the clipboard path runs (the share
 * sheet branch is covered by the shareOrCopy unit tests).
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const clipboard = (page: import('@playwright/test').Page) => page.evaluate<string>('navigator.clipboard.readText()');

test('Copy link on a post card and in the post window puts the post link on the clipboard', async ({ page }) => {
  await seedAuthenticatedSession(page);

  const card = page.getByRole('article').first();
  await card.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByText('Link copied')).toBeVisible();
  const cardLink = await clipboard(page);
  expect(cardLink).toMatch(/\/posts\/\d+$/);

  await card.getByRole('button', { name: 'View comments' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  expect(await clipboard(page)).toBe(cardLink);
});

test('Copy link in the session detail menu copies the session link', async ({ page }) => {
  await seedAuthenticatedSession(page, '/');
  await page.goto('/sessions/1');

  const detail = page.getByRole('dialog');
  await detail.getByRole('button', { name: 'Share this session' }).click();
  await page.getByRole('menuitem', { name: 'Copy link' }).click();
  expect(await clipboard(page)).toMatch(/\/sessions\/1$/);
});

test('Copy link in the board window copies the board link with its sport', async ({ page }) => {
  await seedAuthenticatedSession(page);
  await page.goto('/leaderboards/regions/101?sportId=3&countryId=1');

  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  expect(await clipboard(page)).toMatch(/\/leaderboards\/regions\/101\?sportId=3&countryId=1$/);
});

test('our own link pasted in a comment opens the item in place, without a page load', async ({ page }) => {
  await seedAuthenticatedSession(page);
  const origin = new URL(page.url()).origin;

  await page.getByRole('article').first().getByRole('button', { name: 'View comments' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Add a comment').fill(`join ${origin}/sessions/1 now`);
  await dialog.getByRole('button', { name: 'Post comment' }).click();

  // A marker on window survives a router navigation and is lost by a full page load.
  await page.evaluate('window.__kept = true');
  await dialog.getByRole('link', { name: `${origin}/sessions/1` }).click();

  await expect(page).toHaveURL(/\/sessions\/1$/);
  await expect(page.getByRole('heading', { name: 'Sunday pickup run' })).toBeVisible();
  expect(await page.evaluate('window.__kept')).toBe(true);
});
