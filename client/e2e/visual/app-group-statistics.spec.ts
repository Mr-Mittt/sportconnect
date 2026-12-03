import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-65: full-page visual regression of the group's Statistics tab (Members segment) across the standard 3 breakpoints.
 * `mockGroup` ("Friday Night Football") has statistics on and 24 members (the first 20 shown); the mock handlers are
 * `e2e/mocks/handlers/stats.ts`. The clock is frozen as in every visual spec and the "Updated" time is masked.
 *
 * Baselines are OS-specific (font rendering): new files, generated on Linux by the `client-visual` workflow (BASELINE-UPDATE-1).
 */

const FROZEN_TIME = new Date('2026-07-07T19:00:00');
const breakpoints = [375, 768, 1280] as const;

for (const width of breakpoints) {
  test(`groups — statistics tab @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/groups');

    await page
      .getByRole('group', { name: 'Group filter' })
      .getByRole('button', { name: /Friday Night Football/ })
      .click();
    await page.getByRole('tab', { name: 'Statistics' }).click();
    await expect(page.getByRole('region', { name: 'Members' })).toContainText('20 of 24');
    await page.evaluate('document.fonts.ready');

    await expect(page).toHaveScreenshot(`group-statistics-${width}.png`, {
      fullPage: true,
      mask: [page.getByText(/^Updated /)],
    });
  });
}
