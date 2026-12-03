import { signIn } from '../mocks/keycloakStub.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * SPORT-19: the statistics and ranking switch inside the "Record schema" section of the admin sport
 * detail, end to end in a real browser (real route tree, the MSW sport mocks).
 *
 * The mock catalogue seeds Badminton on (its record schema lists scoreboard columns), Pickleball off, and
 * Tennis on with no record schema at all (the "on but nothing collected" note). Admin screens are
 * English-only, so the locators use the English text.
 */

const SWITCH = { name: 'Statistics and ranking' };

test('Admin statistics switch — turning it on saves at once and survives a reload', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/admin/sports/3'); // Pickleball, off in the mock

  const toggle = page.getByRole('switch', SWITCH);
  await expect(toggle).toHaveAttribute('aria-checked', 'false');

  await toggle.click();
  // No confirmation for "on": the saved state shows at once.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  await page.reload();
  await expect(page.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'true');
});

test('Admin statistics switch — turning it off asks first, and cancel keeps it on', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/admin/sports/1'); // Badminton, on in the mock

  const toggle = page.getByRole('switch', SWITCH);
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  await toggle.click();
  const dialog = page.getByRole('dialog', { name: 'Switch off statistics and ranking?' });
  await expect(dialog).toContainText('Statistics and leaderboards for Badminton stop showing');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  await toggle.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Switch off' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-checked', 'false');

  await page.reload();
  await expect(page.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'false');
});

test('Admin statistics switch — notes that an on sport with no scoreboard columns collects nothing', async ({ page }) => {
  await signIn(page, 'admin');

  await page.goto('/admin/sports/4'); // Tennis: on, no record schema
  await expect(page.getByRole('note')).toContainText('STATISTICS_NOT_CONFIGURED');

  await page.goto('/admin/sports/1'); // Badminton: on, its schema lists columns
  await expect(page.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByLabel('Record schema document (JSON)', { exact: true })).toContainText('scoreboard');
  await expect(page.getByRole('note')).toHaveCount(0);
});
