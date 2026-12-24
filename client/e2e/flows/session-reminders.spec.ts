import {
  mockLocation,
  pickSportPill,
  seedAuthenticatedSession,
  seedEmptyUpcomingMatchesOnNextLoad,
} from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-85: the session reminders dialog. Two entry points: a "Remind me" pill beside "Create session" on the Matches page
 * (opens the list) and a "Remind me" button in the footer of the rail's "Join a match" Discover dialog (opens the add form). The form starts with the active sport; a
 * venue is chosen through the session form's own picker; the zone is never asked. mockUser has no profile region, so "Your region"
 * is disabled with its hint here.
 */
test.describe('1280px: the reminders dialog', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('add a venue reminder from the footer, see it listed, open its detail and delete it', async ({
    page,
    mockSessionId,
  }) => {
    await seedEmptyUpcomingMatchesOnNextLoad(mockSessionId);
    await seedAuthenticatedSession(page);
    await pickSportPill(page, 'Pickleball');

    // the Discover dialog's footer entry closes it and opens the add form with the active sport already chosen
    await page.getByRole('button', { name: 'Join a match' }).click();
    const discover = page.getByRole('dialog', { name: 'Discover today session' });
    await expect(discover.getByText('Not found? Set a reminder.')).toBeVisible();
    await discover.getByRole('button', { name: 'Remind me' }).click();
    await expect(discover).toBeHidden();
    const dialog = page.getByRole('dialog', { name: 'New reminder' });
    await expect(dialog.getByLabel('Sport')).toHaveValue(/\d+/);
    await expect(dialog.getByRole('radio', { name: 'Your region' })).toBeDisabled();
    await expect(dialog.getByText(/Add your region in your profile/)).toBeVisible();

    // a venue reminder with no venue is not sent
    await dialog.getByRole('button', { name: 'Save reminder' }).click();
    await expect(dialog.getByText('Choose a location.')).toBeVisible();

    // choose the venue through the session form's picker
    await dialog.getByRole('button', { name: 'Choose location' }).click();
    await page.getByRole('menuitem', { name: 'Choose a location…' }).click();
    const locationDialog = page.getByRole('dialog', { name: 'Choose a location' });
    await locationDialog.getByLabel('Search locations').fill('Riverside');
    await locationDialog.getByRole('button', { name: 'Search' }).click();
    await locationDialog.getByText(mockLocation.name, { exact: true }).click();
    await expect(dialog.getByText(mockLocation.name)).toBeVisible();

    // "Before" needs one time; the picker offers one by default
    await dialog.getByRole('radio', { name: 'Before' }).check();
    const request = page.waitForRequest(
      (r) => r.url().endsWith('/api/session-reminders') && r.method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Save reminder' }).click();
    const body = (await request).postDataJSON() as Record<string, unknown>;
    expect(body).toMatchObject({
      areaType: 'LOCATION',
      locationId: mockLocation.id,
      timeMode: 'BEFORE',
    });
    expect(typeof body.zoneId).toBe('string');
    expect(body.fromAt).toBeUndefined();

    // back on the list
    const list = page.getByRole('dialog', { name: 'Reminders' });
    await expect(list.getByText(new RegExp(`Pickleball · ${mockLocation.name}`))).toBeVisible();
    await expect(list.getByText(/^Before /)).toBeVisible();

    // detail, read-only, then back
    await list.getByRole('button', { name: 'Reminder actions' }).click();
    await page.getByRole('menuitem', { name: 'Detail' }).click();
    const detail = page.getByRole('dialog', { name: 'Reminder' });
    await expect(detail.getByText('Time zone')).toBeVisible();
    await detail.getByRole('button', { name: 'Back' }).click();

    // delete
    await page
      .getByRole('dialog', { name: 'Reminders' })
      .getByRole('button', { name: 'Reminder actions' })
      .click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(page.getByText(/No reminders yet/)).toBeVisible();
  });

  test('the pill beside "Create session" opens the list, and a first visit shows the empty line', async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, '/matches');
    await page.getByRole('button', { name: 'Remind me' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Reminders' });
    await expect(dialog.getByText(/No reminders yet/)).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Add a reminder' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
  });
});
