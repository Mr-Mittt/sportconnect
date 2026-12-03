import type { Page } from '@playwright/test';
import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-67 (SESSION-91, SESSION-92): the season area of a group session's detail, the left side of the one row of buttons of its bottom bar (`design-reference-season.html`,
 * "Session footer"). The owner of `mockOwnedGroup` ("Weekend Tennis Ladder") opens "Ladder night", which the mock says is in the ongoing AUTO season "Autumn ladder":
 * Remove from season (after a confirmation) turns into Re-add to season, and back. A cancelled session has a disabled Add to season that
 * explains itself in a tip on hover (the no-season and draft tips are Vitest's). The mock handlers are `e2e/mocks/handlers/groups.ts` (the fitting read and the link call).
 */

async function openDetail(page: Page, title: string) {
  await seedAuthenticatedSession(page, '/groups');
  await pickSportPill(page, 'Pickleball');
  await page
    .getByRole('group', { name: 'Group filter' })
    .getByRole('button', { name: /Weekend Tennis Ladder/ })
    .click();
  await page
    .getByRole('region', { name: "Today's group sessions" })
    .getByRole('button', { name: `${title} — View details` })
    .click();
  return page.getByRole('dialog').filter({ hasText: title });
}

test('Session footer — an owner removes a session from its season and adds it back (CLIENT-SESSION-67)', async ({
  page,
}) => {
  const detail = await openDetail(page, 'Ladder night');
  const area = detail.getByTestId('season-area');

  await test.step('1. the session is in the ongoing season: Remove from season, with the season name beside it, on the left', async () => {
    await expect(area.getByRole('button', { name: 'Remove from season' })).toBeVisible();
    await expect(area).toContainText('Autumn ladder');
    const dialogBox = await detail.boundingBox();
    const areaBox = await area.boundingBox();
    expect(areaBox!.x - dialogBox!.x).toBeLessThan(60);
    // every button of the footer is on one row (owner, 2026-12-02): Remove from season and Cancel session share a line
    const removeBox = await area.getByRole('button', { name: 'Remove from season' }).boundingBox();
    const cancelBox = await detail.getByRole('button', { name: 'Cancel session' }).boundingBox();
    const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
    expect(Math.abs(middle(removeBox!) - middle(cancelBox!))).toBeLessThan(8);
    expect(cancelBox!.x).toBeGreaterThan(removeBox!.x);
  });

  await test.step('2. Remove asks first and says the games come out of the numbers at once; Keep it changes nothing', async () => {
    await area.getByRole('button', { name: 'Remove from season' }).click();
    const confirm = page.getByRole('dialog', { name: 'Remove from Autumn ladder?' });
    await expect(confirm).toContainText("come out of the season's numbers at once");
    await confirm.getByRole('button', { name: 'Keep it' }).click();
    await expect(area.getByRole('button', { name: 'Remove from season' })).toBeVisible();
  });

  await test.step('3. confirming removes it: an AUTO season now offers Re-add to season', async () => {
    await area.getByRole('button', { name: 'Remove from season' }).click();
    await page
      .getByRole('dialog', { name: 'Remove from Autumn ladder?' })
      .getByRole('button', { name: 'Remove' })
      .click();
    await expect(area.getByRole('button', { name: 'Re-add to season' })).toBeVisible();
    await expect(area).toContainText('Autumn ladder');
  });

  await test.step('4. Re-add to season puts it back at once', async () => {
    await area.getByRole('button', { name: 'Re-add to season' }).click();
    await expect(area.getByRole('button', { name: 'Remove from season' })).toBeVisible();
  });
});

test('Session footer — a cancelled session cannot be added: a disabled Add to season with its tip on hover (CLIENT-SESSION-67)', async ({
  page,
}) => {
  const detail = await openDetail(page, 'Ladder night');
  await detail.getByRole('button', { name: 'Cancel session' }).click();
  const confirm = page.getByRole('dialog', { name: 'Cancel this session?' });
  await confirm.getByRole('textbox', { name: 'Reason for cancelling' }).fill('Court closed');
  await confirm.getByRole('button', { name: 'Cancel session' }).click();

  const button = detail.getByRole('button', { name: 'Add to season' });
  await expect(button).toBeDisabled();
  await button.hover();
  await expect(detail.getByRole('tooltip')).toHaveText(
    'A cancelled session cannot be added to a season',
  );
  await expect(
    detail.getByRole('button', { name: /Remove from season|Re-add to season/ }),
  ).toHaveCount(0);
});
