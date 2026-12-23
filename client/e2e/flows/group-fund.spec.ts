import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-GROUP-FUND-1: the group fund's Settings section and Fund tab. `mockOwnedGroup` ("Weekend Tennis Ladder", the test user owns it) never had a fund;
 * `mockGroup` ("Friday Night Football", the test user only belongs to it) has its fund on, Treasurer Alex Chen, balance 250 000 ₫.
 */

const OWNED = 'Weekend Tennis Ladder';
const MEMBER = 'Friday Night Football';
const SECTION = 'Group fund';

async function openGroup(page: Page, groupName: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (groupName === OWNED) await pickSportPill(page, 'Pickleball'); // CLIENT-SESSION-42: no "All" pill
  await page.getByRole('group', { name: 'Group filter' }).getByRole('button', { name: new RegExp(groupName) }).click();
}

test('Group fund — the owner sees the Fund tab before setup, turns it on for the first time, and turning it off asks first', async ({ page }) => {
  await openGroup(page, OWNED);
  // A manager sees the tab as soon as the fund state is known, even for a fund never set up (isFundTabVisible); only members wait for it to be on.
  // Never assert its absence here: it is absent only while the state is still loading, so that passes or fails with the timing.
  await page.getByRole('tab', { name: 'Fund' }).click();
  await expect(page.getByText(/not set up yet/)).toBeVisible();

  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: SECTION, exact: true }).click();

  const turnOn = page.getByRole('button', { name: 'Turn on the fund' });
  await expect(turnOn).toBeDisabled();
  await page.getByRole('combobox', { name: 'Choose the Treasurer' }).fill('sam');
  await page.getByRole('option', { name: /Sam Ito/ }).click();
  await page.getByLabel('Opening balance (optional)').fill('500000');
  await expect(page.getByLabel('Opening balance (optional)')).toHaveValue('500 000');
  await turnOn.click();

  await expect(page.getByRole('switch', { name: SECTION, checked: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Fund' }).click();
  await expect(page.getByText('500 000 ₫')).toBeVisible();
  await expect(page.getByText('Sam Ito')).toBeVisible();

  // Off: asks first; the tab stays for an owner, with a note.
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: SECTION, exact: true }).click();
  await page.getByRole('switch', { name: SECTION, checked: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByRole('switch', { name: SECTION, checked: false })).toBeVisible();
  await page.getByRole('tab', { name: 'Fund' }).click();
  await expect(page.getByText(/currently off/)).toBeVisible();
});

test('Group fund — a plain member sees the Fund tab with the balance and cannot change the setting', async ({ page }) => {
  await openGroup(page, MEMBER);

  await page.getByRole('tab', { name: 'Fund' }).click();
  await expect(page.getByText('250 000 ₫')).toBeVisible();
  await expect(page.getByText('Alex Chen', { exact: true })).toBeVisible(); // the Treasurer line; the task rows say "From Alex Chen" once they load

  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByRole('switch', { name: SECTION })).toHaveCount(0);
});

// CLIENT-GROUP-FUND-6 (B37): the Treasurer's payment details.
const QR_PICTURE = fileURLToPath(new URL('../mocks/assets/crop-test-picture.png', import.meta.url));

test('Group fund — a member reads the payment details, copies the account number and enlarges the QR; there is no edit button', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openGroup(page, MEMBER);
  await page.getByRole('tab', { name: 'Fund' }).click();

  const card = page.getByRole('region', { name: 'Payment details' });
  await expect(card.getByText('Vietcombank')).toBeVisible();
  await expect(card.getByText('0123 456 789')).toBeVisible();
  await expect(card.getByText('CHEN ALEX')).toBeVisible();
  await expect(card.getByText(/Write your name/)).toBeVisible();
  await expect(card.getByText(/Set by Alex Chen/)).toBeVisible();
  await expect(card.getByText(/no longer the Treasurer/)).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Edit' })).toHaveCount(0);

  await card.getByRole('button', { name: 'Copy the account number' }).click();
  await expect.poll(() => page.evaluate(() => (navigator as unknown as { clipboard: { readText(): Promise<string> } }).clipboard.readText())).toBe('0123 456 789');

  await card.getByRole('button', { name: 'Enlarge the QR code' }).click();
  await expect(page.getByRole('dialog').getByRole('img', { name: 'Bank QR code for the group fund' })).toBeVisible();
});

test('Group fund — the Treasurer adds payment details and a QR picture, then removes the picture', async ({ page }) => {
  await openGroup(page, OWNED);
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: SECTION, exact: true }).click();
  await page.getByRole('combobox', { name: 'Choose the Treasurer' }).fill('jordan');
  await page.getByRole('option', { name: /Jordan Lee/ }).click();
  await page.getByRole('button', { name: 'Turn on the fund' }).click();
  await expect(page.getByRole('switch', { name: SECTION, checked: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Fund' }).click();
  await page.getByRole('button', { name: 'Add payment details' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Bank', { exact: true }).fill('  Techcombank ');
  await dialog.getByLabel('Account number').fill('9876543210');
  await dialog.getByLabel('Account holder').fill('JORDAN LEE');
  await dialog.getByLabel('Note').fill('Hello\nWorld');
  await dialog.getByLabel('Choose the QR code picture').setInputFiles(QR_PICTURE);
  await expect(page.getByTestId('crop-selection')).toBeVisible();
  await page.getByRole('button', { name: 'Use this crop' }).click();
  await expect(dialog.getByRole('button', { name: 'Remove the picture' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Save' }).click();

  const card = page.getByRole('region', { name: 'Payment details' });
  await expect(card.getByText('Techcombank')).toBeVisible();
  await expect(card.getByText('9876543210')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Enlarge the QR code' })).toBeVisible();

  await card.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove the picture' }).click();
  await page.getByRole('dialog').getByText('Close', { exact: true }).click();
  await expect(card.getByRole('button', { name: 'Enlarge the QR code' })).toHaveCount(0);
  await expect(card.getByText('Techcombank')).toBeVisible();
});

test('Group fund — a value over the limit disables Save and shows the counter in red', async ({ page }) => {
  await openGroup(page, OWNED);
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: SECTION, exact: true }).click();
  await page.getByRole('combobox', { name: 'Choose the Treasurer' }).fill('jordan');
  await page.getByRole('option', { name: /Jordan Lee/ }).click();
  await page.getByRole('button', { name: 'Turn on the fund' }).click();
  await page.getByRole('tab', { name: 'Fund' }).click();
  await page.getByRole('button', { name: 'Add payment details' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Bank', { exact: true }).fill('x'.repeat(101));
  await expect(dialog.getByText('101 / 100')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
});
