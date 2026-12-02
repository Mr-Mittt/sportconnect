import type { Page } from '@playwright/test';
import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-67 (SESSION-91, SESSION-92): a season's detail has the **Sessions** section (the sessions in the season, newest start first, Remove for an owner
 * or admin) and Finalise now with the early-finalise warning (`design-reference-season.html`). `mockOwnedGroup` ("Weekend Tennis Ladder", the test user owns it)
 * has "Autumn ladder" (ongoing, AUTO, four sessions, one more outside it), "Winter league" (completed, MANUAL, with "Late rally" still ongoing) and the finalised
 * "Summer cup"; `mockGroup` ("Friday Night Football", a member) has "Friday ladder". The mock handlers are `e2e/mocks/handlers/groups.ts`.
 */

async function openSeasons(page: Page, groupName: string, sportPill?: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (sportPill !== undefined) await pickSportPill(page, sportPill);
  await page
    .getByRole('group', { name: 'Group filter' })
    .getByRole('button', { name: new RegExp(groupName) })
    .click();
  await page.getByRole('tab', { name: 'Statistics' }).click();
  await page.getByRole('tab', { name: 'Seasons' }).click();
  return page.getByTestId('seasons-segment');
}

test('Season sessions — an owner removes a session from an ongoing season (CLIENT-SESSION-67)', async ({
  page,
}) => {
  const segment = await openSeasons(page, 'Weekend Tennis Ladder', 'Pickleball');
  await segment.getByRole('button', { name: 'Open Autumn ladder' }).click();
  // CLIENT-SESSION-68: the detail opens on Statistics; the sessions are under their own pill
  await segment.getByRole('tab', { name: 'Sessions' }).click();
  const list = segment.getByTestId('season-sessions');

  await test.step('1. the sessions in the season, newest first, with the rule and Remove', async () => {
    await expect(list.getByRole('listitem')).toHaveCount(4);
    await expect(list.getByRole('listitem').first()).toContainText('Ladder night');
    await expect(list.getByRole('listitem').first()).toContainText('Scheduled');
    await expect(list).toContainText(
      'Every session of the group that ends inside the dates counts',
    );
    await expect(list.getByRole('button', { name: /^Remove .* from the season$/ })).toHaveCount(4);
    await expect(list.getByRole('listitem').filter({ hasText: 'Friday friendly' })).toHaveCount(0);
  });

  await test.step('2. Remove asks first; confirming takes it out of the list', async () => {
    await list.getByRole('button', { name: 'Remove Monday night from the season' }).click();
    const dialog = page.getByRole('dialog', { name: 'Remove from Autumn ladder?' });
    await expect(dialog).toContainText("come out of the season's numbers at once");
    await dialog.getByRole('button', { name: 'Remove' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await expect(list.getByText('Monday night')).toHaveCount(0);
  });

  await test.step('3. an ongoing season has no Finalise now', async () => {
    await expect(segment.getByRole('button', { name: 'Finalise now' })).toHaveCount(0);
  });
});

test('Season sessions — an owner finalises a completed season with an unfinished session (CLIENT-SESSION-67)', async ({
  page,
}) => {
  const segment = await openSeasons(page, 'Weekend Tennis Ladder', 'Pickleball');
  await segment.getByRole('button', { name: 'Open Winter league' }).click();
  // CLIENT-SESSION-68: the detail opens on Statistics; the sessions are under their own pill
  await segment.getByRole('tab', { name: 'Sessions' }).click();

  await test.step('1. the warning names the unfinished session; Wait hides it', async () => {
    const warning = segment.getByTestId('unfinished-sessions-warning');
    await expect(warning).toContainText('1 session of this season is not finished yet');
    await expect(warning).toContainText('Late rally');
    await warning.getByRole('button', { name: 'Wait for the automatic finalise' }).click();
    await expect(warning).toHaveCount(0);
    await expect(segment.getByRole('button', { name: 'Finalise now' })).toBeVisible();
  });

  await test.step('2. Finalise now says what it does, then freezes the season', async () => {
    await segment.getByRole('button', { name: 'Finalise now' }).click();
    const dialog = page.getByRole('dialog', { name: 'Finalise Winter league now?' });
    await expect(dialog).toContainText('freezes the season');
    await dialog.getByRole('button', { name: 'Finalise now' }).click();
    await expect(segment.getByTestId('season-note')).toContainText('The numbers are frozen');
    await expect(segment.getByRole('button', { name: 'Finalise now' })).toHaveCount(0);
  });

  await test.step('3. a finalised season shows its sessions read-only', async () => {
    const list = segment.getByTestId('season-sessions');
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await expect(list.getByRole('button', { name: /Remove/ })).toHaveCount(0);
    await expect(list).toContainText(
      'The numbers are frozen. These are the sessions of the season.',
    );
  });
});

test('Season sessions — a member reads the sessions without Remove or Finalise (CLIENT-SESSION-67)', async ({
  page,
}) => {
  const segment = await openSeasons(page, 'Friday Night Football');
  await segment.getByRole('button', { name: 'Open Friday ladder' }).click();
  // CLIENT-SESSION-68: the detail opens on Statistics; the sessions are under their own pill
  await segment.getByRole('tab', { name: 'Sessions' }).click();
  const list = segment.getByTestId('season-sessions');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Friday 5-a-side');
  await expect(list.getByRole('button', { name: /Remove/ })).toHaveCount(0);
  await expect(segment.getByRole('button', { name: /Finalise now/ })).toHaveCount(0);
});
