import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { fillCreateGroupGeo, pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-MEDIA-2: a group's avatar and cover are uploads, set with PUT /api/groups/{id}/avatar|cover and removed with DELETE.
 * Settings (owner or admin only) applies a finished upload at once, with no Save; the create form keeps the ids and applies them
 * once the group exists. `mockOwnedGroup` ("Weekend Tennis Ladder") is the group the test user owns, `mockGroup` the one they only belong to.
 */

const OWNED = 'Weekend Tennis Ladder';
const MEMBER = 'Friday Night Football';
const PICTURE = fileURLToPath(new URL('../mocks/assets/crop-test-picture.png', import.meta.url));

async function openGeneral(page: Page, groupName: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (groupName === OWNED) await pickSportPill(page, 'Pickleball');
  await page.getByRole('group', { name: 'Group filter' }).getByRole('button', { name: new RegExp(groupName) }).click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'General', exact: true }).click();
}

test('Settings: an owner uploads a cover and it is applied at once, then removes it', async ({ page }) => {
  await openGeneral(page, OWNED);
  await page.getByLabel('Group cover file').setInputFiles(PICTURE);
  const crop = page.getByRole('dialog', { name: 'Adjust Group cover' });
  await expect(crop).toBeVisible();

  const put = page.waitForRequest((request) => /\/api\/groups\/\d+\/cover$/.test(request.url()) && request.method() === 'PUT');
  await crop.getByRole('button', { name: 'Use this crop' }).click();
  const body = (await (await put).postDataJSON()) as { mediaId: string };
  expect(body.mediaId).toBeTruthy();
  await expect(page.getByRole('button', { name: 'Remove Group cover' })).toBeVisible();

  const del = page.waitForRequest((request) => /\/api\/groups\/\d+\/cover$/.test(request.url()) && request.method() === 'DELETE');
  await page.getByRole('button', { name: 'Remove Group cover' }).click();
  await del;
  await expect(page.getByRole('button', { name: 'Remove Group cover' })).toHaveCount(0);
});

test('Settings: a plain member is not offered the pictures', async ({ page }) => {
  await openGeneral(page, MEMBER);
  await expect(page.getByText('Pictures', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Group cover file')).toHaveCount(0);
});

test('Create group: the avatar is applied after the group exists, never sent with the group', async ({ page }) => {
  await seedAuthenticatedSession(page, '/groups');
  await page.getByRole('button', { name: 'Create Group' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a group' });
  await dialog.locator('#create-group-name').fill('Sunday Runners');
  await fillCreateGroupGeo(dialog);
  await dialog.getByLabel('Group avatar file').setInputFiles(PICTURE);
  await page.getByRole('dialog', { name: 'Adjust Group avatar' }).getByRole('button', { name: 'Use this crop' }).click();
  await expect(dialog.getByText('Ready. Applied when you create the group.')).toBeVisible();

  const created = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/groups' && request.method() === 'POST');
  const applied = page.waitForRequest((request) => /\/api\/groups\/\d+\/avatar$/.test(request.url()) && request.method() === 'PUT');
  await dialog.getByRole('button', { name: 'Create group' }).click();
  expect(JSON.parse((await created).postData() ?? '{}')).not.toHaveProperty('avatarUrl');
  expect(((await applied).postDataJSON() as { mediaId: string }).mediaId).toBeTruthy();
});

test('Create group: when the picture cannot be applied the group stays and a toast says so', async ({ page }) => {
  await seedAuthenticatedSession(page, '/groups');
  await page.getByRole('button', { name: 'Create Group' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a group' });
  await dialog.locator('#create-group-name').fill('mock-fail-set-picture runners');
  await fillCreateGroupGeo(dialog);
  await dialog.getByLabel('Group cover file').setInputFiles(PICTURE);
  await page.getByRole('dialog', { name: 'Adjust Group cover' }).getByRole('button', { name: 'Use this crop' }).click();
  await expect(dialog.getByText('Ready. Applied when you create the group.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Create group' }).click();
  await expect(page.getByText('The group was created, but the cover could not be saved. Add it again from the group\'s Settings.')).toBeVisible();
  await expect(dialog).toBeHidden();
});
