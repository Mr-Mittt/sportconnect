import type { Page } from '@playwright/test';
import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-65 (SESSION-73): the group's Statistics tab, Members segment. `mockGroup` ("Friday Night Football", the test user only
 * belongs to it, Badminton) has statistics ON and 24 members with a counted game (a second page of 20 + 4); `mockOwnedGroup` ("Weekend
 * Tennis Ladder", the test user owns it) has them OFF. The mock handlers are \`e2e/mocks/handlers/stats.ts\`.
 */

const MEMBER = 'Friday Night Football';
const OWNED = 'Weekend Tennis Ladder';

async function openStatistics(page: Page, groupName: string, sportPill?: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (sportPill !== undefined) await pickSportPill(page, sportPill);
  await page
    .getByRole('group', { name: 'Group filter' })
    .getByRole('button', { name: new RegExp(groupName) })
    .click();
  await page.getByRole('tab', { name: 'Statistics' }).click();
}

test('Group statistics — the members list, Load more, a member detail and back (CLIENT-SESSION-65)', async ({
  page,
}) => {
  test.setTimeout(90000);
  await openStatistics(page, MEMBER);
  const tab = page.getByTestId('group-statistics-tab');

  await test.step('1. the tab is after Sessions; the list shows 20 of 24 members with the 24-hour note; the Members, Leaderboard and Seasons pills', async () => {
    const tabs = await page
      .getByRole('tablist', { name: 'Group sections' })
      .getByRole('tab')
      .allTextContents();
    expect(tabs.map((text) => text.trim())).toEqual([
      'Posts',
      'Sessions',
      'Statistics',
      'Chat',
      'Members',
      'Settings',
    ]);
    const list = tab.getByRole('region', { name: 'Members' });
    await expect(list).toContainText('20 of 24');
    await expect(tab.getByTestId('stats-lag-hint')).toBeVisible();
    await expect(
      list.getByRole('button', { name: 'Open the statistics of Member 1', exact: true }),
    ).toHaveCount(1); // the table's button (the card list is hidden at this width)
    await expect(tab.getByTestId('segment-tabs').getByRole('tab')).toHaveText([
      'Members',
      'Leaderboard',
      'Seasons', // CLIENT-SESSION-43
    ]);
  });

  await test.step("2. the group's own columns (no points difference) and Load more brings the other 4", async () => {
    // the content column is narrower than 640px here, so the list is the card form: one line of Label: value pairs in the group's own order
    const firstCard = tab.getByTestId('stats-cards').getByRole('listitem').first();
    const stats = firstCard.locator('[data-stat]');
    const columns: Array<string | null> = [];
    for (let index = 0; index < (await stats.count()); index += 1)
      columns.push(await stats.nth(index).getAttribute('data-stat'));
    expect(columns).toEqual(['games', 'wins', 'losses', 'winRate', 'sessions']);
    // the signed-in user (7th by games on the server) is moved first and marked (You)
    await expect(firstCard).toContainText('(You)');
    await expect(firstCard).toContainText('Games:33');
    await tab.getByRole('button', { name: 'Load more' }).click();
    await expect(tab.getByRole('region', { name: 'Members' })).toContainText('24 of 24');
    await expect(tab.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  });

  await test.step('3. a member row opens the detail: totals and partners (20 of 22, then Load more)', async () => {
    await tab
      .getByTestId('stats-cards')
      .getByRole('button', { name: 'Open the statistics of Member 3', exact: true })
      .click();
    const detail = tab.getByTestId('member-detail');
    await expect(detail.getByTestId('stats-players-name').first()).toHaveText('Member 3');
    const totals = detail.getByRole('region', { name: 'Totals' });
    await expect(totals.locator('[data-stat="games"]')).toContainText('24');
    await expect(totals.locator('[data-stat="winRate"]')).toContainText('63%');
    const partners = detail.getByRole('region', { name: 'Partners' });
    await expect(partners).toContainText('20 of 22');
    await partners.getByRole('button', { name: 'Load more' }).click();
    await expect(partners).toContainText('22 of 22');
  });

  await test.step('4. Back returns to the members list, which still has all 24', async () => {
    await tab.getByRole('button', { name: "Back to the members' statistics" }).click();
    await expect(tab.getByRole('region', { name: 'Members' })).toContainText('24 of 24');
  });

  await test.step('5. the name search, on the Members title line: a member on page 2 is found, accents and case ignored', async () => {
    const search = tab.getByPlaceholder('Member name');
    await expect(search).toBeVisible();
    await search.fill('member 23');
    const cards = tab.getByTestId('stats-cards').getByRole('listitem');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Member 23');
    await search.fill('zzz');
    await expect(tab.getByText('No member matches this name.')).toBeVisible();
    await search.fill('');
    await expect(tab.getByTestId('stats-cards').getByRole('listitem').first()).toContainText(
      '(You)',
    );
  });
});

test('Group statistics — a group with statistics off tells an owner so and links to the Settings tab (CLIENT-SESSION-65)', async ({
  page,
}) => {
  await openStatistics(page, OWNED, 'Pickleball');
  const tab = page.getByTestId('group-statistics-tab');
  await expect(tab.getByText('Statistics are off for this group')).toBeVisible();
  await expect(tab.getByText("Turn them on to count the group's games")).toBeVisible();
  await expect(tab.getByRole('region', { name: 'Members' })).toHaveCount(0);
  await tab.getByRole('button', { name: 'Go to group settings' }).click();
  await expect(page.getByRole('tab', { name: 'Settings', selected: true })).toBeVisible();
});

test('Group tabs — the tab rail narrows with the card between 768 and 960px instead of staying 150px (owner, 2026-12-01)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStatistics(page, MEMBER);
  const rail = page.getByRole('tablist', { name: 'Group sections' });
  const widths: Record<number, number> = {};
  for (const viewport of [768, 900, 1280]) {
    await page.setViewportSize({ width: viewport, height: 900 });
    await page.waitForTimeout(200);
    widths[viewport] = (await rail.boundingBox())!.width;
  }
  // never under 120px, never over 150px, and narrower where the card is narrower
  expect(widths[768]).toBeGreaterThanOrEqual(119);
  expect(widths[768]).toBeLessThan(widths[1280]);
  expect(widths[900]).toBeLessThanOrEqual(widths[1280]);
  expect(widths[1280]).toBeLessThanOrEqual(150.5);
});
