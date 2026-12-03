import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-42: visual regression of the leaderboards across the standard 3 breakpoints, from `design-reference-leaderboard.html`:
 *  - `groups — leaderboard @ <w>px` → `group-leaderboard-<w>.png`: the group's Statistics tab, Leaderboard segment (`mockGroup`: 20 of 24
 *    entries, ties 1, 1, 3, the test user pinned at rank 22), full page;
 *  - `profile — place board modal @ <w>px` → `profile-place-board-<w>.png`: the region board in the modal opened from the Profile statistics,
 *    dialog-scoped.
 * The clock is frozen as in every visual spec; the "Ranked …" time is the browser's local time of a fixed instant, so it is masked.
 *
 * Baselines are OS-specific (font rendering): new files, generated on Linux by the `client-visual` workflow (BASELINE-UPDATE-1).
 */

const FROZEN_TIME = new Date('2026-07-07T19:00:00');
const breakpoints = [375, 768, 1280] as const;

for (const width of breakpoints) {
  test(`groups — leaderboard @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/groups');
    await page
      .getByRole('group', { name: 'Group filter' })
      .getByRole('button', { name: /Friday Night Football/ })
      .click();
    await page.getByRole('tab', { name: 'Statistics', exact: true }).click();
    await page.getByRole('tab', { name: 'Leaderboard' }).click();
    await expect(
      page.getByTestId('group-leaderboard').getByTestId('leaderboard-board'),
    ).toBeVisible();
    await page.evaluate('document.fonts.ready');

    await expect(page).toHaveScreenshot(`group-leaderboard-${width}.png`, {
      fullPage: true,
      mask: [page.getByTestId('board-ranked-line')],
    });
  });

  test(`profile — place board modal @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/profile');
    await page.getByRole('tab', { name: 'Statistics' }).click();
    await page.getByRole('button', { name: /View the board of Vietnam, Hanoi/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Leaderboards' });
    await expect(dialog.getByTestId('leaderboard-board')).toBeVisible();
    await page.evaluate('document.fonts.ready');

    await expect(dialog).toHaveScreenshot(`profile-place-board-${width}.png`, {
      mask: [dialog.getByText(/Ranked /)],
    });
  });
}
