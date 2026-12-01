import type { Page } from '@playwright/test';
import { mockMyProfile, pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-GROUP-GEO-1 (B25): a group has a country and a region. The Create group form shows the Sport (pre-filled with the active sport), the Country and
 * the Region (pre-filled from the owner's profile; all required); the group header shows the place under the name; the Settings tab's General section has
 * a Location part (owner or admin: the two selects with the blue Save and an Undo; member: text). `mockOwnedGroup` ("Weekend Tennis Ladder", Pickleball,
 * the test user owns it) and `mockGroup` ("Friday Night Football", Badminton, a member) are both in Vietnam, Hanoi. The reference mock has Vietnam (Hanoi, Ho
 * Chi Minh City) and Singapore (no regions). The default test profile has no country, so the pre-fill test routes `GET /api/users/me` itself.
 */

const OWNED = 'Weekend Tennis Ladder';
const MEMBER = 'Friday Night Football';

async function openGroup(page: Page, name: string, sportPill?: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (sportPill !== undefined) await pickSportPill(page, sportPill);
  await page.getByRole('group', { name: 'Group filter' }).getByRole('button', { name: new RegExp(name) }).click();
}

async function openGeo(page: Page) {
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'General', exact: true }).click();
  return page.getByTestId('group-geo-section');
}

test('Group location — create with the owner profile pre-fill, the header line, edit with Save and Undo, the leave guard and a coded error (CLIENT-GROUP-GEO-1)', async ({ page }) => {
  test.setTimeout(120000);
  await page.route('**/api/users/me', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { success: true, message: 'ok', data: { ...mockMyProfile, countryId: 1, regionId: 102, regionName: 'Ho Chi Minh City' }, timestamp: '' } })
      : route.fallback(),
  );
  await seedAuthenticatedSession(page, '/groups');

  await test.step('1. the Create group form shows the active sport and the profile country and region, all changeable; Create needs all of them', async () => {
    await page.getByRole('button', { name: 'Create Group' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create a group' });
    await expect(dialog.locator('#create-group-sport')).not.toHaveValue('');
    await expect(dialog.getByLabel('Country')).toHaveValue('1');
    await expect(dialog.getByLabel('Region')).toHaveValue('102');
    await expect(dialog.getByText('Pre-filled from your profile. You can change it.')).toBeVisible();
    await dialog.locator('#create-group-name').fill('Sunday Runners');
    await expect(dialog.getByRole('button', { name: 'Create group' })).toBeEnabled();
    // another country clears the region, and Create waits for a new one
    await dialog.getByLabel('Country').selectOption({ label: 'Singapore' });
    await expect(dialog.getByLabel('Region')).toHaveValue('');
    await expect(dialog.getByRole('button', { name: 'Create group' })).toBeDisabled();
    await dialog.getByLabel('Country').selectOption({ label: 'Vietnam' });
    await dialog.getByLabel('Region').selectOption({ label: 'Hanoi' });
    await dialog.getByRole('button', { name: 'Create group' }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step('2. the new group is selected and its header shows the place under the name', async () => {
    await expect(page.getByTestId('group-place')).toHaveText(' · Vietnam, Hanoi');
  });
});

test('Group location — an owner edits it in Settings (Save, Undo, the leave guard, a refused region), a member only reads it (CLIENT-GROUP-GEO-1)', async ({ page }) => {
  test.setTimeout(120000);
  await openGroup(page, OWNED, 'Pickleball');
  const region = (geo: ReturnType<Page['getByTestId']>) => geo.getByLabel('Region');

  await test.step('1. the header shows the group place', async () => {
    await expect(page.getByTestId('group-place')).toHaveText(' · Vietnam, Hanoi');
  });

  const geo = await openGeo(page);

  await test.step('2. General has a Location part: the saved pair, Save and Undo disabled', async () => {
    await expect(geo.getByLabel('Country')).toHaveValue('1');
    await expect(region(geo)).toHaveValue('101');
    await expect(geo.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(geo.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  await test.step('3. Undo asks first and puts the saved region back', async () => {
    await region(geo).selectOption({ label: 'Ho Chi Minh City' });
    await geo.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Undo changes' }).click();
    await expect(region(geo)).toHaveValue('101');
  });

  await test.step('4. a region of another country alone cannot be saved: the pair is both or neither', async () => {
    await geo.getByLabel('Country').selectOption({ label: 'Singapore' });
    await expect(region(geo)).toHaveValue('');
    await expect(geo.getByRole('button', { name: 'Save' })).toBeDisabled();
    await geo.getByLabel('Country').selectOption({ label: 'Vietnam' });
    await expect(region(geo)).toBeEnabled();
  });

  await test.step('5. leaving with an unsaved location asks; Check unsaved changes stays, and the changed select blinks', async () => {
    await region(geo).selectOption({ label: 'Ho Chi Minh City' });
    await page.getByRole('tab', { name: 'Posts' }).click();
    const dialog = page.getByRole('dialog', { name: 'Unsaved changes' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Check unsaved changes' }).click();
    await expect(page.getByRole('tab', { name: 'Settings', selected: true })).toBeVisible();
    await expect(page.locator('[data-blink="true"]')).toHaveCount(1);
    await expect(page.locator('[data-blink="true"]')).toContainText('Region');
  });

  await test.step('6. a refused region shows its coded line under the part and keeps the draft', async () => {
    await page.route(/\/api\/groups\/\d+$/, (route) =>
      route.request().method() === 'PUT'
        ? route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ success: false, message: 'English server prose', data: null, errorCode: 'REGION_UNKNOWN', timestamp: '' }),
          })
        : route.fallback(),
    );
    await geo.getByRole('button', { name: 'Save' }).click();
    await expect(geo.getByRole('alert')).toHaveText('That region is no longer available. Pick another one.');
    await expect(region(geo)).toHaveValue('102');
    await page.unroute(/\/api\/groups\/\d+$/);
  });

  await test.step('7. Save sends the pair together, the header follows and the part is clean again', async () => {
    await geo.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('group-place')).toHaveText(' · Vietnam, Ho Chi Minh City');
    await expect(geo.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(region(geo)).toHaveValue('102');
    await page.getByRole('tab', { name: 'Posts' }).click();
    await expect(page.getByRole('dialog')).toBeHidden(); // nothing unsaved: leaving is free
  });
});

test('Group location — a member reads the place as text, with no selects and no Save (CLIENT-GROUP-GEO-1)', async ({ page }) => {
  await openGroup(page, MEMBER);
  await expect(page.getByTestId('group-place')).toHaveText(' · Vietnam, Hanoi');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'General', exact: true }).click();
  await expect(page.getByTestId('group-geo-text')).toHaveText('Vietnam, Hanoi');
  await expect(page.getByTestId('group-geo-section')).toHaveCount(0);
});
