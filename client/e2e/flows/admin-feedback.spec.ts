import { signIn } from '../mocks/keycloakStub.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-FEEDBACK-2: the admin feedback list in a real browser. `mocks/handlers/adminFeedback.ts` serves 45 rows (newest first,
 * 20 per page) and pages them for real, so Next, Previous and a deep link on `?page=` are exercised against the real route tree.
 */
test('Admin feedback — an admin reads the list and pages through it', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/admin');
  await page.getByRole('link', { name: 'Feedback' }).first().click();
  await expect(page).toHaveURL('/admin/feedback');

  const rows = page.getByRole('listitem');
  await expect(rows).toHaveCount(20);
  await expect(rows.first()).toContainText('Sender 1');
  await expect(rows.first()).toContainText('Feedback message 1');
  await expect(rows.first()).toContainText('/groups/1');
  // a sender whose row is gone, and a message with a line break
  await expect(rows.nth(4)).toContainText('Unknown user');
  await expect(rows.nth(6)).toContainText('second line');
  await expect(page.getByText('Page 1 of 3 · 45 in total')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page).toHaveURL('/admin/feedback?page=2');
  await expect(rows.first()).toContainText('Feedback message 21');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(rows).toHaveCount(5);
  await expect(rows.last()).toContainText('Feedback message 45');
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();

  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page).toHaveURL('/admin/feedback?page=2');
  await expect(rows.first()).toContainText('Feedback message 21');
});

test('Admin feedback — a deep link opens the named page and survives a reload', async ({
  page,
}) => {
  await signIn(page, 'admin');
  await page.goto('/admin/feedback?page=3');
  await expect(page.getByRole('listitem')).toHaveCount(5);
  await expect(page.getByText('Page 3 of 3 · 45 in total')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('listitem').first()).toContainText('Feedback message 41');
});
