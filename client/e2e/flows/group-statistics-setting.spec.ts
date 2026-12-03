import type { Page } from '@playwright/test';
import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-60: the group Settings tab's "Statistics and leaderboard" section (the group's one switch for member statistics and its
 * leaderboard, SESSION-78). `mockOwnedGroup` ("Weekend Tennis Ladder", the test user owns it) has the switch OFF; `mockGroup` ("Friday Night
 * Football", the test user only belongs to it) has it ON. The section sits after Sessions, collapsed like the others; a change asks first in
 * both directions and is saved at once, apart from the tab's Permission draft.
 */

const OWNED = 'Weekend Tennis Ladder';
const MEMBER = 'Friday Night Football';
const SECTION = 'Statistics and leaderboard';

async function openSettings(page: Page, groupName: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (groupName === OWNED) await pickSportPill(page, 'Pickleball'); // CLIENT-SESSION-42: no "All" pill
  await page.getByRole('group', { name: 'Group filter' }).getByRole('button', { name: new RegExp(groupName) }).click();
  await page.getByRole('tab', { name: 'Settings' }).click();
}

test('Group statistics setting — the owner turns it on and off, each after a confirmation, and it survives a reload', async ({ page }) => {
  await openSettings(page, OWNED);

  const section = page.getByRole('button', { name: SECTION, exact: true });
  await expect(section).toHaveAttribute('data-state', 'closed');
  await section.click();

  const toggle = page.getByRole('switch', { name: SECTION, checked: false });
  await expect(page.getByText(/Turning it on counts sessions from now on/)).toBeVisible();

  // On: asks first; cancel changes nothing.
  await toggle.click();
  const onDialog = page.getByRole('dialog', { name: 'Turn on statistics and leaderboard?' });
  await expect(onDialog).toContainText('Everyone in the group sees a post');
  await onDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('switch', { name: SECTION, checked: false })).toBeVisible();

  await toggle.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('switch', { name: SECTION, checked: true })).toBeVisible();

  // Off: asks first too.
  await page.getByRole('switch', { name: SECTION, checked: true }).click();
  const offDialog = page.getByRole('dialog', { name: 'Turn off statistics and leaderboard?' });
  await expect(offDialog).toContainText('What was counted stays visible');
  await offDialog.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByRole('switch', { name: SECTION, checked: false })).toBeVisible();

  // Turn it on once more and reload: the mock stored it.
  await page.getByRole('switch', { name: SECTION, checked: false }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('switch', { name: SECTION, checked: true })).toBeVisible();
  await page.reload();
  await page.getByRole('group', { name: 'Group filter' }).getByRole('button', { name: new RegExp(OWNED) }).click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: SECTION, exact: true }).click();
  await expect(page.getByRole('switch', { name: SECTION, checked: true })).toBeVisible();
});

test('Group statistics setting — a plain member sees the state and cannot change it', async ({ page }) => {
  await openSettings(page, MEMBER);

  await page.getByRole('button', { name: SECTION, exact: true }).click();
  await expect(page.getByText('On', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^${SECTION}: `) })).toHaveCount(0);
});
