import type { Page } from '@playwright/test';
import {
  mockResultSchemaStatsListDefault,
  pickSportPill,
  seedAuthenticatedSession,
} from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-62 (SESSION-84, SESSION-54) and CLIENT-SESSION-66's editor: the group's own list of stats and ranking rules in the Settings tab's
 * "Statistics and leaderboard" section (`design-reference-group-stats-list.html`), and the Leaderboard's "Ranking rule" popup. `mockOwnedGroup`
 * ("Weekend Tennis Ladder", Pickleball: only a Single board, the test user owns it) is the owner's group, its statistics switch is off at first;
 * `mockGroup` ("Friday Night Football", Badminton: groups by PARTNER, so a Pair part; the test user is a member) is the reader's. The sport lists
 * games, wins, losses, win rate, points for and sessions, turns Points against off (so Pts +/- is off by its operand) and does not list Wins +/-.
 * Handlers: `e2e/mocks/handlers/groups.ts`.
 */

const SECTION = 'Statistics and leaderboard';

async function openSettings(page: Page, group: string, sportPill?: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (sportPill !== undefined) await pickSportPill(page, sportPill);
  await page
    .getByRole('group', { name: 'Group filter' })
    .getByRole('button', { name: new RegExp(group) })
    .click();
  await page.getByRole('tab', { name: 'Settings' }).click();
}

const part = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('Group stats config — an owner edits the stats list and the Single ranking, with the errors and the sport fallbacks (CLIENT-SESSION-62)', async ({
  page,
}) => {
  test.setTimeout(120000);
  // the sport's own stats list (what Reset to default fills in) is the one the settings mock reports
  await page.route('**/api/sports/3/result-schema', (route) =>
    route.fulfill({
      json: {
        success: true,
        message: 'Result schema retrieved successfully',
        data: mockResultSchemaStatsListDefault,
        timestamp: new Date().toISOString(),
      },
    }),
  );
  await openSettings(page, 'Weekend Tennis Ladder', 'Pickleball');

  await test.step('1. every on/off of the Settings tab is a switch (the Permission section too)', async () => {
    await page.getByRole('button', { name: 'Permission', exact: true }).click();
    await expect(page.getByRole('switch', { name: 'Allow member posts' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Allow member posts: (On|Off)/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'General', exact: true }).click();
    await expect(page.getByRole('switch', { name: 'Private group' })).toBeVisible();
  });

  await test.step("2. turn the group's statistics on; the section has Statistics and Ranking · Player (Pickleball has no Pair board), collapsed", async () => {
    await page.getByRole('button', { name: SECTION, exact: true }).click();
    await page.getByRole('switch', { name: SECTION, checked: false }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Turn on' }).click();
    await expect(page.getByRole('switch', { name: SECTION, checked: true })).toBeVisible();
    await expect(part(page, 'Statistics')).toHaveAttribute('aria-expanded', 'false');
    await expect(part(page, 'Ranking · Player')).toHaveAttribute('aria-expanded', 'false');
    await expect(part(page, 'Ranking · Pair')).toHaveCount(0);
  });

  await test.step("3. Statistics: nine switches, the sport's off stats read-only with their reasons, a stat the sport does not list can be added", async () => {
    await part(page, 'Statistics').click();
    const list = page.getByTestId('stats-list-part');
    await expect(list.getByRole('switch')).toHaveCount(9);
    await expect(list.getByRole('switch', { name: 'Pts against' })).toBeDisabled();
    await expect(list.getByText('Turned off by the sport')).toBeVisible();
    await expect(list.getByRole('switch', { name: 'Pts +/-' })).toBeDisabled();
    await expect(list.getByText('Needs a stat the sport turned off')).toBeVisible();
    await expect(list.getByRole('switch', { name: 'Win +/-', checked: false })).toBeEnabled();
    await expect(list.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  await test.step('4. turn Win +/- on, Save (the blue button) asks first, the list is saved and Save is disabled again', async () => {
    const list = page.getByTestId('stats-list-part');
    await list.getByRole('switch', { name: 'Win +/-' }).click();
    await list.getByRole('button', { name: 'Save' }).click();
    const dialog = page.getByRole('dialog', { name: 'Save the list of stats?' });
    await expect(dialog).toContainText('a post tells the group');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(list.getByRole('switch', { name: 'Win +/-', checked: true })).toBeVisible();
    await expect(list.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(list.getByRole('button', { name: 'Reset to default' })).toBeEnabled();
  });

  await test.step('5. Ranking · Player: four slots, set Won then Games (low first), listed from 5 games, Save', async () => {
    await part(page, 'Ranking · Player').click();
    const ranking = page.getByTestId('ranking-part-SINGLE');
    await expect(ranking.getByRole('combobox')).toHaveCount(4);
    await expect(ranking.getByText('(this group has none)')).toBeVisible();
    await ranking.getByRole('combobox', { name: 'Ranking key 1' }).selectOption('wins');
    await ranking.getByRole('combobox', { name: 'Ranking key 2' }).selectOption('games');
    await ranking
      .getByRole('group', { name: 'Direction 2' })
      .getByRole('button', { name: 'Low first' })
      .click();
    // a chosen slot has a red cross that clears it; an empty slot is blank
    await ranking.getByRole('combobox', { name: 'Ranking key 3' }).selectOption('losses');
    await ranking.getByRole('button', { name: 'Clear key 3' }).click();
    await expect(ranking.getByRole('combobox', { name: 'Ranking key 3' })).toHaveValue('');
    await expect(ranking.getByRole('option', { name: 'None' })).toHaveCount(0);
    // the minimum is a number above 0
    const min = ranking.getByRole('spinbutton', { name: 'Minimum games' });
    await min.fill('0');
    await expect(ranking.getByRole('alert')).toHaveText('Enter a number above 0.');
    await expect(ranking.getByRole('button', { name: 'Save' })).toBeDisabled();
    await min.fill('5');
    // a stat is taken by one slot only
    await expect(
      ranking.getByRole('combobox', { name: 'Ranking key 3' }).getByRole('option', { name: 'Won' }),
    ).toBeDisabled();
    await ranking.getByRole('button', { name: 'Save' }).click();
    await expect(ranking.getByText(/this group's own rule/)).toBeVisible();
    await expect(ranking.getByRole('button', { name: 'Reset to default' })).toBeEnabled();
    await expect(ranking.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  await test.step('6. a stat the rule names cannot leave the list: 409, said in plain words', async () => {
    const list = page.getByTestId('stats-list-part');
    await list.getByRole('switch', { name: 'Won' }).click();
    await list.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(list.getByRole('alert')).toHaveText(
      'Won is used by the Player ranking rule of this group. Change or remove the rule first.',
    );
    // Undo (left of Save) asks first, then rolls the unsaved change back
    await list.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Undo changes' }).click();
    await expect(list.getByRole('switch', { name: 'Won', checked: true })).toBeVisible();
    await expect(list.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  await test.step('7. Reset to default asks first and fills the sport rule; changed, it is the group own rule; unchanged, Save removes the group own rule', async () => {
    const ranking = page.getByTestId('ranking-part-SINGLE');
    const key = (n: number) => ranking.getByRole('combobox', { name: `Ranking key ${n}` });
    // the sport's rule (wins, win rate, listed from 3 games) fills the form: nothing is saved yet
    await ranking.getByRole('button', { name: 'Reset to default' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset to default' }).click();
    await expect(key(1)).toHaveValue('wins');
    await expect(key(2)).toHaveValue('winRate');
    await expect(ranking.getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue('3');
    await expect(ranking.getByText(/this group's own rule/)).toBeVisible();
    // changed after the reset, it is saved as the group's own rule
    await ranking.getByRole('spinbutton', { name: 'Minimum games' }).fill('4');
    await ranking.getByRole('button', { name: 'Save' }).click();
    await expect(ranking.getByText(/this group's own rule/)).toBeVisible();
    await expect(ranking.getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue('4');
    // reset again and save it as it is: it is the sport's rule, so the group's own rule is removed
    await ranking.getByRole('button', { name: 'Reset to default' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset to default' }).click();
    await expect(ranking.getByRole('spinbutton', { name: 'Minimum games' })).toHaveValue('3');
    await ranking.getByRole('button', { name: 'Save' }).click();
    await expect(ranking.getByText(/this group has none/)).toBeVisible();
    await expect(key(2)).toHaveValue('winRate');
    await expect(ranking.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
  });

  await test.step("8. the Leaderboard's Ranking rule popup shows the order, and Change opens this part in the Settings tab", async () => {
    await page.getByRole('tab', { name: 'Statistics', exact: true }).click();
    await page.getByRole('tab', { name: 'Leaderboard' }).click();
    await page.getByRole('button', { name: 'Ranking rule' }).click();
    await expect(page.getByText('Ranked by (Players)')).toBeVisible();
    await expect(page.getByTestId('rule-order')).toContainText('Won');
    await page.getByRole('button', { name: 'Change' }).click();
    await expect(page.getByRole('tab', { name: 'Settings', selected: true })).toBeVisible();
    await expect(part(page, 'Ranking · Player')).toHaveAttribute('aria-expanded', 'true');
  });

  await test.step('9. Reset to default fills the sport list (nothing saved); Save clears the group own list', async () => {
    await part(page, 'Statistics').click();
    const list = page.getByTestId('stats-list-part');
    await list.getByRole('button', { name: 'Reset to default' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset to default' }).click();
    await expect(list.getByRole('switch', { name: 'Win +/-', checked: false })).toBeVisible();
    await expect(list.getByRole('button', { name: 'Save' })).toBeEnabled();
    await list.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(list.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(list.getByRole('button', { name: 'Reset to default' })).toBeDisabled();
  });

  await test.step('10. leaving with an unsaved part asks; Check unsaved changes stays, opens that part and blinks the changed row', async () => {
    const list = page.getByTestId('stats-list-part');
    await list.getByRole('switch', { name: 'Win +/-' }).click();
    await part(page, 'Statistics').click(); // collapse it: the check must open it again
    await page.getByRole('tab', { name: 'Posts' }).click();
    const dialog = page.getByRole('dialog', { name: 'Unsaved changes' });
    await expect(dialog).toContainText(
      "You have unsaved changes to this group's settings. Discard them, or save before leaving?",
    );
    await dialog.getByRole('button', { name: 'Check unsaved changes' }).click();
    await expect(part(page, 'Statistics')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('[data-blink="true"]')).toHaveCount(1);
    await expect(page.locator('[data-blink="true"]')).toContainText('Win +/-');
    await expect(page.getByRole('tab', { name: 'Settings', selected: true })).toBeVisible();
    await list.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Undo changes' }).click();
    await page.getByRole('tab', { name: 'Posts' }).click();
    await expect(page.getByRole('tab', { name: 'Posts', selected: true })).toBeVisible();
  });
});

test('Group stats config — a member reads the lists and the popup, a Badminton group has the Pair ranking part (CLIENT-SESSION-62)', async ({
  page,
}) => {
  await openSettings(page, 'Friday Night Football');
  await page.getByRole('button', { name: SECTION, exact: true }).click();

  await expect(part(page, 'Statistics')).toBeVisible();
  await expect(part(page, 'Ranking · Player')).toBeVisible();
  await expect(part(page, 'Ranking · Pair')).toBeVisible();

  await part(page, 'Statistics').click();
  const list = page.getByTestId('stats-list-part');
  await expect(list.getByRole('switch')).toHaveCount(0);
  await expect(list.getByRole('button', { name: 'Save' })).toHaveCount(0);

  await part(page, 'Ranking · Pair').click();
  const pair = page.getByTestId('ranking-part-PARTNER');
  await expect(pair.getByRole('combobox', { name: 'Ranking key 1' })).toBeDisabled();
  await expect(pair.getByRole('button', { name: 'Save' })).toHaveCount(0);
  // a Pair ranking has no Sessions (single only)
  await expect(
    pair.getByRole('combobox', { name: 'Ranking key 1' }).getByRole('option', { name: 'Sessions' }),
  ).toHaveCount(0);

  await page.getByRole('tab', { name: 'Statistics', exact: true }).click();
  await page.getByRole('tab', { name: 'Leaderboard' }).click();
  await page.getByRole('button', { name: 'Ranking rule' }).click();
  await expect(page.getByTestId('rule-order')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change' })).toHaveCount(0);
});
