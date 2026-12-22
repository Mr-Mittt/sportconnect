import type { Page } from '@playwright/test';
import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-43 (SESSION-55): the Seasons segment of the group's Statistics tab (`design-reference-season.html`): the list with the status chips and the
 * All / Open / Finished filter, a season's detail header in place, the create and edit form in place, the overlap and limit rules, and cancel. `mockOwnedGroup`
 * ("Weekend Tennis Ladder", the test user owns it, Pickleball) has one open season (Autumn ladder, ongoing, from the group's ranks) and three finished ones (Winter league,
 * completed, CLIENT-SESSION-67; Summer cup, finalised; Spring test, cancelled); `mockGroup` ("Friday Night Football", a member) has one ongoing season (Friday ladder). Dates are relative to today: the mock handlers
 * are \`e2e/mocks/handlers/groups.ts\`. A season needs the sport's statistics, not the group's switch, so the owner's group (switch off) has the pill too.
 */

const OWNED = 'Weekend Tennis Ladder';
const MEMBER = 'Friday Night Football';

const isoDay = (offset: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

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

const season = (segment: ReturnType<Page['getByTestId']>, name: string) =>
  segment.getByRole('button', { name: `Open ${name}` });

test('Group seasons — an owner lists, opens, creates, edits and cancels a season, with the overlap and limit rules (CLIENT-SESSION-43)', async ({
  page,
}) => {
  test.setTimeout(150000);
  const segment = await openSeasons(page, OWNED, 'Pickleball');

  await test.step('1. the list: newest start first, each with its status, and Create season', async () => {
    await expect(segment.getByRole('button', { name: /^Open / })).toHaveText([
      /^Autumn ladder/,
      /^Winter league/,
      /^Summer cup/,
      /^Spring test/,
    ]);
    await expect(season(segment, 'Winter league').getByTestId('season-status')).toHaveText('Completed');
    await expect(season(segment, 'Autumn ladder').getByTestId('season-status')).toHaveText(
      'Ongoing',
    );
    await expect(season(segment, 'Autumn ladder')).toContainText("From the group's ranks");
    await expect(season(segment, 'Summer cup').getByTestId('season-status')).toHaveText(
      'Finalised',
    );
    await expect(season(segment, 'Spring test').getByTestId('season-status')).toHaveText(
      'Cancelled',
    );
    await expect(segment.getByRole('button', { name: 'Create season' })).toBeEnabled();
  });

  await test.step('2. the Open and Finished filters', async () => {
    await segment.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(season(segment, 'Autumn ladder')).toBeVisible();
    await expect(season(segment, 'Summer cup')).toHaveCount(0);
    await segment.getByRole('button', { name: 'Finished' }).click();
    await expect(season(segment, 'Summer cup')).toBeVisible();
    await expect(season(segment, 'Spring test')).toBeVisible();
    await expect(season(segment, 'Autumn ladder')).toHaveCount(0);
    await segment.getByRole('button', { name: 'All' }).click();
  });

  await test.step('3. an ongoing season opens in place: Cancel season but no Edit; Back returns to the list', async () => {
    await season(segment, 'Autumn ladder').click();
    const header = segment.getByTestId('season-detail-header');
    await expect(header.getByRole('heading', { name: 'Autumn ladder' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Cancel season' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await segment.getByRole('button', { name: 'Back to the seasons' }).click();
    await expect(season(segment, 'Autumn ladder')).toBeVisible();
  });

  await test.step('4. a finalised season shows its note and no action', async () => {
    await season(segment, 'Summer cup').click();
    await expect(segment.getByTestId('season-note')).toContainText('The numbers are frozen.');
    await expect(segment.getByRole('button', { name: /^(Edit|Cancel season)$/ })).toHaveCount(0);
    await segment.getByRole('button', { name: 'Back to the seasons' }).click();
  });

  await test.step('5. create a season: the form shows the group stat list and rule read-only; the date rules disable Create', async () => {
    await segment.getByRole('button', { name: 'Create season' }).click();
    await expect(segment.getByRole('heading', { name: 'Create a season' })).toBeVisible();
    await expect(segment.getByTestId('season-rule-summary')).toContainText('Win rate');
    await expect(segment.getByTestId('season-rule-SINGLE')).toContainText(
      'Players · Won (high first)',
    );
    await expect(
      segment.getByText("These come from the group's settings when the season is created."),
    ).toBeVisible();
    const create = segment.getByRole('button', { name: 'Create season' });
    // leaving with something entered asks first: Back, another pill, another group tab; Discard and Back then leave
    await segment.getByLabel('Name').fill('Winter cup');
    await segment.getByRole('button', { name: 'Back to the seasons' }).click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await expect(leave).toBeVisible();
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(segment.getByLabel('Name')).toHaveValue('Winter cup');
    await page.getByTestId('segment-tabs').getByRole('tab', { name: 'Members' }).click();
    await page
      .getByRole('dialog', { name: 'Leave without saving?' })
      .getByRole('button', { name: 'Keep editing' })
      .click();
    await expect(segment.getByLabel('Name')).toHaveValue('Winter cup');
    // another group tab goes through the page's unsaved-changes dialog, worded for the season; Check unsaved changes stays and blinks the form
    await page.getByRole('tab', { name: 'Posts' }).click();
    const unsaved = page.getByRole('dialog', { name: 'Unsaved changes' });
    await expect(unsaved).toContainText('You have an unsaved season.');
    await unsaved.getByRole('button', { name: 'Check unsaved changes' }).click();
    await expect(page.getByRole('tab', { name: 'Statistics', selected: true })).toBeVisible();
    await expect(page.locator('[data-blink="true"]')).toHaveCount(1);
    await expect(segment.getByLabel('Name')).toHaveValue('Winter cup');
    // Discard asks too, and Leave goes back to the list; the form is opened again for the rules
    await segment.getByRole('button', { name: 'Discard' }).click();
    await page
      .getByRole('dialog', { name: 'Leave without saving?' })
      .getByRole('button', { name: 'Leave' })
      .click();
    await expect(season(segment, 'Autumn ladder')).toBeVisible();
    await segment.getByRole('button', { name: 'Create season' }).click();
    await segment.getByLabel('Name').fill('Winter cup');
    await segment.getByLabel('Name').fill('Winter cup');
    await segment.getByLabel('Start date').fill(isoDay(-1));
    await segment.getByLabel('Last day (included)').fill(isoDay(20));
    await expect(segment.getByTestId('season-date-problem')).toHaveText(
      'The start date cannot be in the past.',
    );
    await expect(create).toBeDisabled();
    await segment.getByLabel('Start date').fill(isoDay(25));
    // the last day is limited to 31 days after the start: a later one is cut to it, and the overlap rule is said
    await segment.getByLabel('Last day (included)').fill(isoDay(120));
    await expect(segment.getByLabel('Last day (included)')).toHaveValue(isoDay(55));
    await expect(segment.getByTestId('season-overlap-hint')).toContainText(
      'cannot overlap another season',
    );
    await segment.getByLabel('Last day (included)').fill(isoDay(40));
    await expect(segment.getByTestId('season-date-problem')).toHaveCount(0);
    await segment.getByRole('radio', { name: /Manual/ }).click();
    await create.click();
  });

  await test.step('6. the new season opens: scheduled, manual, with Edit and Cancel season; the group now has 2 open seasons', async () => {
    const header = segment.getByTestId('season-detail-header');
    await expect(header.getByRole('heading', { name: 'Winter cup' })).toBeVisible();
    await expect(header.getByTestId('season-status')).toHaveText('Scheduled');
    await expect(header).toContainText('Manual');
    await expect(header.getByRole('button', { name: 'Edit' })).toBeVisible();
    await segment.getByRole('button', { name: 'Back to the seasons' }).click();
    await expect(segment.getByRole('button', { name: 'Create season' })).toBeDisabled();
    await expect(
      segment.getByText(
        'A group can have at most 2 open seasons. Cancel or finish one to create another.',
      ),
    ).toBeVisible();
  });

  await test.step('7. editing into the ongoing season refuses with the overlap naming it, and keeps the draft', async () => {
    await season(segment, 'Winter cup').click();
    await segment.getByRole('button', { name: 'Edit' }).click();
    await expect(segment.getByRole('heading', { name: 'Edit season' })).toBeVisible();
    await expect(segment.getByLabel('Name')).toHaveValue('Winter cup');
    await expect(segment.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await segment.getByLabel('Start date').fill(isoDay(10));
    await segment.getByRole('button', { name: 'Save changes' }).click();
    await expect(segment.getByRole('alert')).toContainText(
      'These dates overlap with season "Autumn ladder"',
    );
    await expect(segment.getByLabel('Start date')).toHaveValue(isoDay(10));
  });

  await test.step('8. a change that does not overlap is saved and the season shows again', async () => {
    await segment.getByLabel('Start date').fill(isoDay(25));
    await segment.getByLabel('Name').fill('Winter cup 2');
    await segment.getByRole('button', { name: 'Save changes' }).click();
    await expect(
      segment.getByTestId('season-detail-header').getByRole('heading', { name: 'Winter cup 2' }),
    ).toBeVisible();
  });

  await test.step('9. cancelling asks first; keeping changes nothing, confirming cancels and frees an open place', async () => {
    await segment.getByRole('button', { name: 'Cancel season' }).click();
    const dialog = page.getByRole('dialog', { name: 'Cancel Winter cup 2?' });
    await dialog.getByRole('button', { name: 'Keep the season' }).click();
    await expect(
      segment.getByTestId('season-detail-header').getByTestId('season-status'),
    ).toHaveText('Scheduled');
    await segment.getByRole('button', { name: 'Cancel season' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel season' }).click();
    await expect(
      segment.getByTestId('season-detail-header').getByTestId('season-status'),
    ).toHaveText('Cancelled');
    await expect(segment.getByTestId('season-note')).toContainText('This season was cancelled.');
    await segment.getByRole('button', { name: 'Back to the seasons' }).click();
    await expect(segment.getByRole('button', { name: 'Create season' })).toBeEnabled();
  });
});

test('Group seasons — a member reads the seasons and sees no action (CLIENT-SESSION-43)', async ({
  page,
}) => {
  const segment = await openSeasons(page, MEMBER);
  await expect(season(segment, 'Friday ladder')).toBeVisible();
  await expect(segment.getByRole('button', { name: 'Create season' })).toHaveCount(0);
  await season(segment, 'Friday ladder').click();
  await expect(
    segment.getByTestId('season-detail-header').getByRole('heading', { name: 'Friday ladder' }),
  ).toBeVisible();
  await expect(segment.getByRole('button', { name: /^(Edit|Cancel season)$/ })).toHaveCount(0);
});
