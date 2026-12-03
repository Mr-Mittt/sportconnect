import type { Page } from '@playwright/test';
import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-42 (SESSION-54): the leaderboards. `mockGroup` ("Friday Night Football", the test user is a member, statistics on) has a board of
 * 24 single players (ranks 1, 1, 3 …; the test user at rank 22, so on the second page) and 4 pairs; `mockOwnedGroup` ("Weekend Tennis Ladder",
 * the test user owns it) has the group switch off; the Profile's place rows open the region 101 and country 1 boards in a modal. The handlers
 * are `e2e/mocks/handlers/leaderboard.ts`.
 */

const MEMBER = 'Friday Night Football';
const OWNED = 'Weekend Tennis Ladder';

async function openGroupTab(page: Page, groupName: string, tab: string, sportPill?: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (sportPill !== undefined) await pickSportPill(page, sportPill);
  await page
    .getByRole('group', { name: 'Group filter' })
    .getByRole('button', { name: new RegExp(groupName) })
    .click();
  await page.getByRole('tab', { name: tab, exact: true }).click();
}

test('Leaderboard — the group board: centred pills, ties, my pinned row, Load more, Pairs (CLIENT-SESSION-42)', async ({
  page,
}) => {
  test.setTimeout(90000);
  await openGroupTab(page, MEMBER, 'Statistics');
  const tab = page.getByTestId('group-statistics-tab');

  await test.step('1. the Members, Leaderboard and Seasons pills are centred in the card', async () => {
    const pills = tab.getByTestId('segment-tabs');
    await expect(pills.getByRole('tab')).toHaveText(['Members', 'Leaderboard', 'Seasons']);
    const card = await tab.boundingBox();
    const first = await pills.getByRole('tab').first().boundingBox();
    const last = await pills.getByRole('tab').last().boundingBox();
    expect(card && first && last).toBeTruthy();
    const pillsCentre = (first!.x + last!.x + last!.width) / 2;
    const cardCentre = card!.x + card!.width / 2;
    expect(Math.abs(pillsCentre - cardCentre)).toBeLessThan(4);
  });

  await test.step('2. Leaderboard: ranked line, 20 entries, ties 1, 1, 3, rank changes, no Build now for a member', async () => {
    await tab.getByRole('tab', { name: 'Leaderboard' }).click();
    const board = tab.getByTestId('group-leaderboard');
    await expect(board.getByTestId('board-ranked-line')).toContainText('built every night');
    const cards = board.getByTestId('board-cards').getByRole('listitem');
    await expect(cards).toHaveCount(21); // 20 entries + my pinned row under them
    const ranks = await board.getByTestId('board-cards').locator('b').allTextContents();
    expect(ranks.slice(0, 4)).toEqual(['1', '1', '3', '4']);
    // medals: gold, gold (a tie), bronze, then none
    await expect(board.getByTestId('board-cards').getByTestId('medal')).toHaveCount(3);
    // the rank numbers are one column: the same left edge with a medal (rows 1 to 3) and without (row 4)
    const numbers = board.getByTestId('board-cards').getByTestId('rank-badge');
    const lefts: number[] = [];
    for (let index = 0; index < 4; index += 1)
      lefts.push((await numbers.nth(index).boundingBox())!.x);
    expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThan(1);
    // what follows the rank starts at one x: row 1's medal, row 4's first avatar (no medal space) and both stat lines
    const cardsLoc = board.getByTestId('board-cards').getByRole('listitem');
    const medalX = (await cardsLoc.nth(0).getByTestId('medal').boundingBox())!.x;
    const avatarX = (await cardsLoc.nth(3).getByTestId('board-players').boundingBox())!.x;
    const dlX1 = (await cardsLoc.nth(0).locator('dl > div').first().boundingBox())!.x;
    const dlX4 = (await cardsLoc.nth(3).locator('dl > div').first().boundingBox())!.x;
    expect(Math.abs(medalX - avatarX)).toBeLessThan(1);
    expect(Math.abs(dlX1 - medalX)).toBeLessThan(1);
    expect(Math.abs(dlX4 - avatarX)).toBeLessThan(1);
    await expect(board.getByTestId('board-cards').getByTestId('rank-change').first()).toBeVisible();
    await expect(board.getByRole('button', { name: 'Build now' })).toHaveCount(0);
  });

  await test.step('3. I am on page 2: my row is pinned under the page after a divider, marked (You)', async () => {
    const board = tab.getByTestId('group-leaderboard');
    await expect(board.getByRole('separator', { name: 'Your place' })).toHaveCount(1);
    const mine = board.getByTestId('board-cards').locator('[data-me="true"]');
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText('(You)');
    await expect(mine).toContainText('22');
  });

  await test.step('4. Load more brings the last 4 by cursor and my row is in the list (no pinned copy)', async () => {
    const board = tab.getByTestId('group-leaderboard');
    await board.getByRole('button', { name: 'Load more' }).click();
    await expect(board.getByTestId('board-cards').getByRole('listitem')).toHaveCount(24);
    await expect(board.getByRole('separator', { name: 'Your place' })).toHaveCount(0);
    await expect(board.getByRole('button', { name: 'Load more' })).toHaveCount(0);
    await expect(board.getByTestId('board-cards').locator('[data-me="true"]')).toHaveCount(1);
  });

  await test.step('5. Pairs: two names per entry', async () => {
    const board = tab.getByTestId('group-leaderboard');
    await board.getByRole('button', { name: 'Pairs' }).click();
    const cards = board.getByTestId('board-cards').getByRole('listitem');
    await expect(cards).toHaveCount(4);
    await expect(cards.first().getByTestId('board-player-name')).toHaveText([
      'Pair 1 A',
      'Pair 1 B',
    ]);
    // the rank and both players share one line
    const rank = await cards.first().getByTestId('rank-badge').boundingBox();
    const second = await cards.first().getByTestId('board-player-name').last().boundingBox();
    expect(Math.abs(rank!.y + rank!.height / 2 - (second!.y + second!.height / 2))).toBeLessThan(
      12,
    );
  });

  await test.step('6. Wider boards: this profile has no country, so the modal asks for one', async () => {
    await tab.getByRole('button', { name: /Wider boards/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Leaderboards' });
    await expect(dialog.getByText(/Add your country in your profile/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});

test('Leaderboard — a group with statistics off keeps its last board, with a note and no Build now (CLIENT-SESSION-42)', async ({
  page,
}) => {
  await openGroupTab(page, OWNED, 'Statistics', 'Pickleball');
  const tab = page.getByTestId('group-statistics-tab');
  await tab.getByRole('tab', { name: 'Leaderboard' }).click();
  await expect(tab.getByText(/Statistics are off for this group\. The board below/)).toBeVisible();
  await expect(tab.getByTestId('board-cards').getByRole('listitem')).toHaveCount(3);
  await expect(tab.getByRole('button', { name: 'Build now' })).toHaveCount(0);
});

test('Leaderboard — an owner turns statistics on, builds the board and sees the cooldown (CLIENT-SESSION-42)', async ({
  page,
}) => {
  test.setTimeout(90000);
  await openGroupTab(page, OWNED, 'Settings', 'Pickleball');
  await page.getByRole('button', { name: 'Statistics and leaderboard', exact: true }).click();
  await page.getByRole('switch', { name: 'Statistics and leaderboard', checked: false }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('switch', { name: 'Statistics and leaderboard', checked: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Statistics', exact: true }).click();
  const tab = page.getByTestId('group-statistics-tab');
  await tab.getByRole('tab', { name: 'Leaderboard' }).click();
  const build = tab.getByRole('button', { name: 'Build now' });
  await expect(build).toBeEnabled();

  await build.click();
  await expect(tab.getByText('Available again in 60 min')).toBeVisible();
  await expect(build).toBeDisabled();

  // The cooldown survives a switch to the Members pill and back (it lives in the query cache).
  await tab.getByRole('tab', { name: 'Members' }).click();
  await tab.getByRole('tab', { name: 'Leaderboard' }).click();
  await expect(tab.getByText(/Available again in \d+ min/)).toBeVisible();
});

test("Leaderboard — a place row of my statistics opens that place's board in a modal (CLIENT-SESSION-42)", async ({
  page,
}) => {
  await seedAuthenticatedSession(page, '/profile');
  await page.getByRole('tab', { name: 'Statistics' }).click();
  await page.getByRole('button', { name: /View the board of Vietnam, Hanoi/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Leaderboards' });
  await expect(dialog.getByTestId('leaderboard-board')).toBeVisible();
  await expect(dialog.getByText('Vietnam, Hanoi')).toBeVisible();
  await expect(dialog.getByTestId('board-cards').getByRole('listitem')).toHaveCount(3);
  await expect(dialog.getByRole('button', { name: 'Build now' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Pairs' }).click();
  await expect(dialog.getByTestId('board-cards').getByRole('listitem')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // The country row opens the country board.
  await page.getByRole('button', { name: /View the board of Vietnam$/ }).click();
  await expect(
    page.getByRole('dialog', { name: 'Leaderboards' }).getByTestId('leaderboard-board'),
  ).toBeVisible();
});
