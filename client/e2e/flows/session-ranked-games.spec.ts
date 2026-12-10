import { seedAuthenticatedSession, seedResultsRankedOnNextLoad } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-54 (SESSION-88): ranked and normal games in the session detail's Result section and the record dialog.
 * `seedResultsRankedOnNextLoad` makes the Pickleball fixture "Sunday pickup run" ONGOING with the fixture friend JOINED, the sports'
 * statistics switch on, two normal games (the caller against the friend) and one PREPARED ranked game the friend prepared with the
 * caller in it. The mock server answers the two record lists, `ranking-request` and `verify` like SESSION-88 does.
 */
test('Ranked games — groups, confirm a prepared game, propose a normal one (CLIENT-SESSION-54)', async ({
  page,
  mockSessionId,
}) => {
  test.setTimeout(90000);
  await seedResultsRankedOnNextLoad(mockSessionId);
  await seedAuthenticatedSession(page, '/matches');
  await page.getByRole('button', { name: 'Pickleball' }).click();
  await page.getByRole('button', { name: /Sunday pickup run — View details/ }).click();
  const detail = page.getByRole('dialog', { name: 'Sunday pickup run' });
  // CLIENT-SESSION-79: the three-dot menu of the ranked game's row.
  const rankedRowMenu = () =>
    detail.locator('[data-group="ranked"]').getByTestId('record-card').first().getByRole('button', { name: 'Result actions' });

  await test.step('1. the section counts every game, shows ranked games first and the 3 latest of each group while collapsed', async () => {
    await expect(detail.getByRole('button', { name: /Results \(3\)/ })).toBeVisible();
    await expect(detail.getByText('Ranked games (1)')).toBeVisible();
    await expect(detail.getByText('Normal games (2)')).toBeVisible();
    const ranked = (await detail.locator('[data-group="ranked"]').boundingBox())!;
    const normal = (await detail.locator('[data-group="normal"]').boundingBox())!;
    expect(ranked.y).toBeLessThan(normal.y);
    // the prepared game has a green check for the caller, an info button, and no scores' colours yet (it has a score: coloured)
    // CLIENT-SESSION-79: a row's actions are in its three-dot menu.
    await rankedRowMenu().click();
    await expect(page.getByRole('menuitem', { name: 'Confirm this ranked game' })).toHaveCount(1);
    await page.keyboard.press('Escape');
  });

  await test.step('2. expanded, each group has its own foldable header', async () => {
    await detail.getByRole('button', { name: /Results \(3\)/ }).click();
    const rankedHeader = detail.getByRole('button', { name: 'Collapse Ranked games (1)' });
    await expect(rankedHeader).toHaveAttribute('aria-expanded', 'true');
    await rankedHeader.click();
    await expect(detail.getByRole('button', { name: 'Expand Ranked games (1)' })).toHaveAttribute('aria-expanded', 'false');
    await expect(detail.getByTestId('record-card')).toHaveCount(2);
    await detail.getByRole('button', { name: 'Expand Ranked games (1)' }).click();
    await expect(detail.getByTestId('record-card')).toHaveCount(3);
  });

  await test.step('3. confirm the prepared game from the centred dialog; it becomes a ranking game', async () => {
    await rankedRowMenu().click();
    await page.getByRole('menuitem', { name: 'Confirm this ranked game' }).click();
    const dialog = page.getByRole('dialog').filter({ hasText: 'proposes a ranked game' });
    await expect(dialog.getByText('Priya Shah proposes a ranked game')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Wait' })).toBeVisible();
    await dialog.getByRole('button', { name: "Let's go" }).click();
    await expect(dialog).toHaveCount(0);
    await rankedRowMenu().click();
    await expect(page.getByRole('menuitem', { name: 'Confirm this ranked game' })).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Game details' }).click();
    const conditions = page.getByTestId('ranked-details').getByTestId('ranked-conditions');
    await expect(conditions.getByText('All players confirmed (2/2)')).toBeVisible();
    await expect(conditions.locator('li[data-met="true"]')).toHaveCount(2);
    await expect(page.getByTestId('ranked-details-warning')).toHaveCount(0);
    await page.keyboard.press('Escape');
  });

  await test.step('4. propose a normal game: the players are read-only, then it moves into the ranked group', async () => {
    await detail.locator('[data-group="normal"]').getByTestId('record-card').first().getByRole('button', { name: 'Result actions' }).click();
    await page.getByRole('menuitem', { name: 'Propose as a ranked game' }).click();
    const dialog = page.getByRole('dialog').filter({ hasText: 'The players are read-only' });
    await expect(dialog.getByTestId('propose-player')).toHaveCount(2);
    await dialog.getByRole('button', { name: 'Propose' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(detail.getByRole('button', { name: 'Collapse Ranked games (2)' })).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Collapse Normal games (1)' })).toBeVisible();
  });

  await test.step('5. the record dialog has the same groups and a Ranked game checkbox on a new row', async () => {
    await detail.getByRole('button', { name: 'Update' }).click();
    const dialog = page.getByRole('dialog', { name: 'Update results' });
    await expect(dialog.getByRole('button', { name: 'Collapse Ranked games (2)' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Collapse Normal games (1)' })).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: 'Ranked game: the other players are asked to confirm it' }).first()).not.toBeChecked();
  });
});
