import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-41: full-page visual regression of the Profile page's Statistics tab (`design-reference-statistics.html`, "My statistics"),
 * across the standard 3 breakpoints. Badminton is the page's default sport; the mock stats handlers (`e2e/mocks/handlers/stats.ts`) give it
 * totals, two places, 20 of 25 partners and 20 of 45 games, so every card of the tab is drawn. The clock is frozen as in every visual spec
 * and the "Updated" time is the browser's local time of a fixed instant, so it is masked.
 *
 * Baselines are OS-specific (font rendering): new files, generated on Linux by the `client-visual` workflow (BASELINE-UPDATE-1).
 */

const FROZEN_TIME = new Date('2026-07-07T19:00:00');
const breakpoints = [375, 768, 1280] as const;

for (const width of breakpoints) {
  test(`profile — statistics @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/profile');

    await page.getByRole('tab', { name: 'Statistics' }).click();
    await expect(page.getByRole('table', { name: 'Totals' })).toBeVisible();
    await expect(page.getByTestId('stats-game').first()).toBeVisible();
    await expect(page.getByTestId('place-name').first()).toHaveText('Vietnam, Hanoi');
    await page.evaluate('document.fonts.ready');

    await expect(page).toHaveScreenshot(`profile-statistics-${width}.png`, {
      fullPage: true,
      mask: [page.getByText(/^Updated /)],
    });
  });
}
