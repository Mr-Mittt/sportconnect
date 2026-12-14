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
