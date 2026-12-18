import type { Page } from '@playwright/test';
import { finishGroupStatsReset, pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-82 (SESSION-105): the group leaderboard reset. `mockOwnedGroup` ("Weekend Tennis Ladder", the test user owns it) has statistics OFF,
 * so the flow turns them on first (the server refuses a reset otherwise). The mock records a requested date as PENDING; the first read of the group's
 * leaderboard answers PENDING with no entries (the server mid-recount), the next one finds it READY with the date applied. No polling: Refresh asks again.
 */

const OWNED = 'Weekend Tennis Ladder';
const SECTION = 'Statistics and leaderboard';

async function openSettings(page: Page) {
  await seedAuthenticatedSession(page, '/groups');
  await pickSportPill(page, 'Pickleball');
  await page.getByRole('group', { name: 'Group filter' }).getByRole('button', { name: new RegExp(OWNED) }).click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: SECTION, exact: true }).click();
}

test('Group leaderboard reset — set, rebuilding notice, Refresh, label, clear', async ({ page, mockSessionId }) => {
  await openSettings(page);
  await page.getByRole('switch', { name: SECTION, checked: false }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('switch', { name: SECTION, checked: true })).toBeVisible();

  const row = page.getByTestId('stats-reset-section');
  await test.step('1. no reset: the group counts every game; the date is limited and Apply is off until a date is picked', async () => {
    await expect(row.getByTestId('stats-reset-current')).toHaveText('Counting all games.');
    await expect(row.getByLabel('Reset date')).toHaveAttribute('min', '2026-06-05');
    await expect(row.getByRole('button', { name: 'Reset from this date' })).toBeDisabled();
    await expect(row.getByRole('button', { name: 'Clear reset' })).toHaveCount(0);
  });

  await test.step('2. picking a date asks first; confirming locks the row while it rebuilds', async () => {
    await row.getByLabel('Reset date').fill('2026-06-15');
    await row.getByRole('button', { name: 'Reset from this date' }).click();
    const dialog = page.getByRole('dialog', { name: 'Reset the leaderboard?' });
    await expect(dialog).toContainText('only games from Jun 15, 2026 on');
    await dialog.getByRole('button', { name: 'Reset' }).click();
    await expect(row.getByTestId('stats-reset-recounting')).toBeVisible();
    await expect(row.getByLabel('Reset date')).toBeDisabled();
    await expect(row.getByRole('button', { name: 'Reset from this date' })).toBeDisabled();
  });

  await test.step('3. the Leaderboard shows the rebuilding notice with no list; Refresh brings the board and "Counting from"', async () => {
    await page.getByRole('tab', { name: 'Statistics' }).click();
    await page.getByTestId('segment-tabs').getByRole('tab', { name: 'Leaderboard' }).click();
    const notice = page.getByTestId('reset-pending-notice');
    await expect(notice).toContainText('Rebuilding the numbers');
    await expect(page.getByTestId('leaderboard-board')).toHaveCount(0);
    // Refresh while the recount still runs: the notice stays (no timer, no data)
    const answered = page.waitForResponse((response) => response.url().includes('/leaderboard') && response.request().method() === 'GET');
    await notice.getByRole('button', { name: 'Refresh' }).click();
    await answered;
    await expect(notice).toBeVisible();
    await expect(notice.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    await finishGroupStatsReset(mockSessionId);
    await notice.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByTestId('leaderboard-board')).toBeVisible();
    await expect(page.getByTestId('counting-from')).toHaveText('Counting from Jun 15, 2026');
  });

  await test.step('4. Settings now says so, and Clear asks first and returns the group to every game', async () => {
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: SECTION, exact: true }).click(); // the sections open collapsed
    await expect(row.getByTestId('stats-reset-current')).toHaveText('Counting from Jun 15, 2026.');
    await row.getByRole('button', { name: 'Clear reset' }).click();
    const dialog = page.getByRole('dialog', { name: 'Clear the reset?' });
    await expect(dialog).toContainText('count every game again');
    await dialog.getByRole('button', { name: 'Clear' }).click();
    await expect(row.getByTestId('stats-reset-recounting')).toBeVisible();
  });
});

test('Group leaderboard reset — a date before the group was created cannot be applied', async ({ page }) => {
  await openSettings(page);
  await page.getByRole('switch', { name: SECTION, checked: false }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('switch', { name: SECTION, checked: true })).toBeVisible();

  const row = page.getByTestId('stats-reset-section');
  // The field's own limits keep Apply off for a date outside them (the server's coded refusal is covered in the unit tests).
  await expect(row.getByLabel('Reset date')).toHaveAttribute('max', /^\d{4}-\d{2}-\d{2}$/);
  await row.getByLabel('Reset date').fill('2026-06-04');
  await expect(row.getByRole('button', { name: 'Reset from this date' })).toBeDisabled();
});
