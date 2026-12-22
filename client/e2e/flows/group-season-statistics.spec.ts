import type { Page } from '@playwright/test';
import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-68 (SESSION-55): a season's statistics and leaderboard (`design-reference-season.html`, the Statistics and Leaderboard segments). The detail
 * opens on Statistics with the pills Statistics | Leaderboard | Sessions. `mockOwnedGroup` ("Weekend Tennis Ladder", the test user owns it, Pickleball):
 * Autumn ladder (ongoing, from the group's ranks: 3 members, a board with "since the last build" arrows, Build now), Summer cup (finalised from the group's ranks:
 * the final board with a Started column), Winter league (completed, nothing counted: empty states), Spring test (cancelled); `mockGroup` ("Friday Night Football", a
 * member) has Friday ladder (no Build now). Handlers: `e2e/mocks/handlers/seasonStats.ts` and `groups.ts`.
 */

/** The visible copy of a name: a list is both a table and cards, one of them hidden by the width. */
const shown = (segment: ReturnType<Page['getByTestId']>, text: string) =>
  segment.getByText(text).locator('visible=true').first();

async function openSeason(page: Page, groupName: string, seasonName: string, sportPill?: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (sportPill !== undefined) await pickSportPill(page, sportPill);
  await page
    .getByRole('group', { name: 'Group filter' })
    .getByRole('button', { name: new RegExp(groupName) })
    .click();
  await page.getByRole('tab', { name: 'Statistics' }).click();
  await page.getByRole('tab', { name: 'Seasons' }).click();
  const segment = page.getByTestId('seasons-segment');
  await segment.getByRole('button', { name: `Open ${seasonName}` }).click();
  return segment;
}

test('Season statistics and leaderboard — an owner reads the numbers, a member and a finished season are read-only (CLIENT-SESSION-68)', async ({
  page,
}) => {
  test.setTimeout(150000);
  const segment = await openSeason(page, 'Weekend Tennis Ladder', 'Autumn ladder', 'Pickleball');

  await test.step('1. opens on Statistics: the pills, the 24-hour note and the season members', async () => {
    await expect(segment.getByRole('tab')).toHaveText(['Statistics', 'Leaderboard', 'Sessions']);
    await expect(segment.getByRole('tab', { name: 'Statistics' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(segment.getByTestId('season-lag-note')).toContainText('up to 24 hours');
    await expect(shown(segment, 'Linh Tran')).toBeVisible();
    await expect(shown(segment, 'Minh Khoa')).toBeVisible();
  });

  await test.step('2. a member opens in place and goes back', async () => {
    await shown(segment, 'Linh Tran').click();
    await expect(segment.getByTestId('member-detail')).toBeVisible();
    // CLIENT-SESSION-56: the member's head-to-head in this season (4 opponents, no partner part: this member has no partners)
    const h2h = segment.getByRole('region', { name: 'Head-to-head' });
    await expect(h2h.getByText('Season: Autumn ladder')).toBeVisible();
    await expect(h2h.getByTestId('h2h-opponents').getByTestId('h2h-row')).toHaveCount(4);
    await expect(h2h.getByTestId('h2h-partner')).toHaveCount(0);
    await segment.getByRole('button', { name: "Back to the members' statistics" }).click();
    await expect(shown(segment, 'Linh Tran')).toBeVisible();
  });

  await test.step('3. Leaderboard: when it was built, the arrows since the last build and no Started column', async () => {
    await segment.getByRole('tab', { name: 'Leaderboard' }).click();
    await expect(segment.getByTestId('season-leaderboard')).toBeVisible();
    await expect(segment.getByTestId('board-ranked-line')).toContainText('built every night');
    await expect(segment.getByTestId('season-board-note')).toContainText('up to 24 hours');
    await expect(
      segment.getByTestId('board-table').locator('th', { hasText: 'Started' }),
    ).toHaveCount(0);
    await expect(segment.locator('[data-stat="started"]')).toHaveCount(0);
    await expect(segment.getByTestId('rank-change').locator('visible=true').first()).toBeVisible();
  });

  await test.step('4. Pairs reads the season pairs board', async () => {
    await segment.getByRole('button', { name: 'Pairs' }).click();
    await expect(shown(segment, 'Pair 1 A')).toBeVisible();
    await segment.getByRole('button', { name: 'Players' }).click();
  });

  await test.step('5. Build now builds the season board, then waits out the cooldown', async () => {
    const build = segment.getByRole('button', { name: 'Build now' });
    await expect(build).toBeEnabled();
    await build.click();
    await expect(segment.getByText(/Available again in/)).toBeVisible();
    await expect(segment.getByRole('button', { name: 'Build now' })).toBeDisabled();
  });

  await test.step('6. Sessions is still its own pill', async () => {
    await segment.getByRole('tab', { name: 'Sessions' }).click();
    await expect(segment.getByTestId('season-sessions')).toBeVisible();
  });

  await test.step('7. a finalised season that started from the group ranks: the final board with Started and the move since the start', async () => {
    await segment.getByRole('button', { name: 'Back to the seasons' }).click();
    await segment.getByRole('button', { name: 'Open Summer cup' }).click();
    await expect(segment.getByTestId('season-lag-note')).toHaveCount(0);
    await segment.getByRole('tab', { name: 'Leaderboard' }).click();
    await expect(segment.getByTestId('board-ranked-line')).toContainText('Final board, ranked');
    await expect(segment.getByTestId('season-board-note')).toContainText(
      'move since the season started',
    );
    await expect(
      segment.getByTestId('board-table').locator('th', { hasText: 'Started' }),
    ).toHaveCount(1);
    // the board is cards at this width: "Started: #N" on each subject that has an initial rank (the third has none)
    await expect(segment.locator('[data-stat="started"]')).toHaveText([
      /Started:\s*#4/,
      /Started:\s*#1/,
    ]);
    const started = segment.getByTestId('board-started');
    await expect(started).toHaveText(['#4', '#1', '–']);
    await expect(segment.getByRole('button', { name: 'Build now' })).toHaveCount(0);
  });

  await test.step('8. a season that counted nothing has empty states, not errors', async () => {
    await segment.getByRole('button', { name: 'Back to the seasons' }).click();
    await segment.getByRole('button', { name: 'Open Winter league' }).click();
    await expect(segment.getByText('Nothing counted yet')).toBeVisible();
    await segment.getByRole('tab', { name: 'Leaderboard' }).click();
    await expect(segment.getByText('No board yet.')).toBeVisible();
  });
});

test('Season statistics and leaderboard — a member sees the numbers but no Build now (CLIENT-SESSION-68)', async ({
  page,
}) => {
  const segment = await openSeason(page, 'Friday Night Football', 'Friday ladder');
  await expect(segment.getByTestId('season-lag-note')).toBeVisible();
  await segment.getByRole('tab', { name: 'Leaderboard' }).click();
  await expect(segment.getByTestId('season-leaderboard')).toBeVisible();
  await expect(segment.getByRole('button', { name: 'Build now' })).toHaveCount(0);
});
