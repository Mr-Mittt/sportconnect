import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-41 (SESSION-73): the Profile page's Statistics tab. `mockUser` holds a Badminton profile (sportId 1, the default active
 * pill) and a Pickleball one (sportId 3). The mock stats handlers (`e2e/mocks/handlers/stats.ts`) answer like the real read API: Badminton
 * has statistics on (25 partners, two places, 45 counted games, so a second page of each exists); every other sport has them off.
 */
test('Profile statistics — totals, partners, places, games, load more, a sport with statistics off (CLIENT-SESSION-41)', async ({
  page,
}) => {
  test.setTimeout(90000);
  await seedAuthenticatedSession(page, '/profile');
  await page.getByRole('tab', { name: 'Statistics' }).click();
  const tab = page.getByTestId('statistics-tab');

  await test.step('1. the totals: all, ranking and normal side by side, a ratio shown as a percentage, a signed difference', async () => {
    const totals = tab.getByRole('table', { name: 'Totals' });
    await expect(totals.getByRole('columnheader', { name: 'All' })).toBeVisible();
    await expect(totals.getByRole('columnheader', { name: 'Ranking' })).toBeVisible();
    await expect(totals.getByRole('columnheader', { name: 'Normal' })).toBeVisible();
    const wins = totals.getByRole('row', { name: /^Won / });
    await expect(wins.locator('td[data-split="all"]')).toHaveText('27');
    const winRate = totals.getByRole('row', { name: /^Win rate / });
    await expect(winRate.locator('td[data-split="all"]')).toHaveText('60%');
    const diff = totals.getByRole('row', { name: /^Pts \+\/- / });
    await expect(diff.locator('td[data-split="all"]')).toHaveText('+51');
    // the time is the browser's local time of 2026-11-24T05:31Z, so only the prefix is asserted
    await expect(tab.getByText(/^Updated /)).toBeVisible();
    await expect(tab.getByTestId('stats-lag-hint')).toBeVisible();
  });

  await test.step('2. the places: the names come from the reference data; each has a View board button (CLIENT-SESSION-42)', async () => {
    const places = tab.getByRole('region', { name: 'Ranking games by place' });
    await expect(places.getByTestId('place-name').first()).toHaveText('Vietnam, Hanoi');
    await expect(places.getByTestId('place-name').nth(1)).toHaveText('Vietnam');
    const links = places.getByRole('button', { name: /View the board of/ });
    await expect(links).toHaveCount(2);
    await expect(links.first()).toBeEnabled();
  });

  await test.step('3. the partners: 20 of 25, then Load more brings the other 5 and the button goes away', async () => {
    const partners = tab.getByRole('region', { name: 'Partners' });
    await expect(partners.getByText('20 of 25')).toBeVisible();
    await expect(partners.getByTestId('stats-players-name')).toHaveCount(40); // the table and the cards both list every row
    await partners.getByRole('button', { name: 'Load more' }).click();
    await expect(partners.getByText('25 of 25')).toBeVisible();
    await expect(partners.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  });

  await test.step('4. the games history: outcome word and icon, the ranking badge, a title fallback, then Load more by cursor', async () => {
    const history = tab.getByRole('region', { name: 'My games' });
    await expect(history.getByTestId('stats-game')).toHaveCount(20);
    await expect(history.locator('[data-outcome="WIN"]').first()).toHaveText('Won');
    await expect(history.locator('[data-outcome="DRAW"]')).toHaveText('Draw');
    await expect(history.getByTestId('ranking-badge').first()).toHaveText('Ranking');
    await expect(history.getByText('Untitled session')).toBeVisible();
    await history.getByRole('button', { name: 'Load more' }).click();
    await expect(history.getByTestId('stats-game')).toHaveCount(40);
    await history.getByRole('button', { name: 'Load more' }).click();
    await expect(history.getByTestId('stats-game')).toHaveCount(45);
    await expect(history.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  });

  await test.step('5. a sport with statistics off: no numbers, a note, and the history still readable', async () => {
    await page.getByRole('button', { name: 'Pickleball', exact: true }).click();
    await expect(tab.getByText('Statistics are not shown for this sport.')).toBeVisible();
    await expect(tab.getByRole('table', { name: 'Totals' })).toHaveCount(0);
    await expect(
      tab.getByRole('region', { name: 'My games' }).getByText('No game yet.'),
    ).toBeVisible();
    // back to Badminton: the numbers return
    await page.getByRole('button', { name: 'Badminton', exact: true }).click();
    await expect(tab.getByRole('table', { name: 'Totals' })).toBeVisible();
  });
});
