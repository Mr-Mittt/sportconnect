import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * ACCOUNT-5: closing Account Settings with unsaved edits asks first (Keep editing / Discard / Save);
 * closing it untouched does not.
 */

async function openAccountSettings(page: import('@playwright/test').Page) {
  await seedAuthenticatedSession(page, '/profile');
  await page.getByRole('button', { name: 'Your account' }).click();
  await page.getByRole('menuitem', { name: 'Account settings' }).click();
  return page.getByRole('dialog', { name: 'Account settings' });
}

test('closing without edits just closes', async ({ page }) => {
  const settings = await openAccountSettings(page);

  await page.keyboard.press('Escape');

  await expect(settings).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Unsaved changes' })).toBeHidden();
});

test('Esc with edits asks first; Close keeps the edits, Discard closes without saving', async ({ page }) => {
  let saves = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/profile')) saves += 1;
  });
  const settings = await openAccountSettings(page);
  await settings.getByLabel('Bio').fill('Edited but not saved');

  await page.keyboard.press('Escape');
  const prompt = page.getByRole('dialog', { name: 'Unsaved changes' });
  await expect(prompt).toBeVisible();

  await prompt.getByRole('button', { name: 'Close' }).click();
  await expect(prompt).toBeHidden();
  await expect(settings.getByLabel('Bio')).toHaveValue('Edited but not saved');

  await settings.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('dialog', { name: 'Unsaved changes' }).getByRole('button', { name: 'Discard changes' }).click();

  await expect(settings).toBeHidden();
  expect(saves).toBe(0);
});

test('Save in the prompt saves the edits and closes everything', async ({ page }) => {
  const settings = await openAccountSettings(page);
  await settings.getByLabel('Bio').fill('Saved from the prompt');

  const save = page.waitForRequest((request) => request.method() === 'PUT' && request.url().includes('/profile'));
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Unsaved changes' }).getByRole('button', { name: 'Save changes' }).click();

  expect((await save).postDataJSON()).toMatchObject({ bio: 'Saved from the prompt' });
  await expect(settings).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Unsaved changes' })).toBeHidden();
  // ACCOUNT-3: a successful save confirms with a toast.
  await expect(page.getByText('Your account settings were saved.')).toBeVisible();
});

test('the Save button saves and confirms with a toast, keeps the modal open, and closing afterwards does not prompt', async ({ page }) => {
  const settings = await openAccountSettings(page);
  await settings.getByLabel('Bio').fill('Saved from the button');

  const save = page.waitForRequest((request) => request.method() === 'PUT' && request.url().includes('/profile'));
  await settings.getByRole('button', { name: 'Save changes' }).click();

  expect((await save).postDataJSON()).toMatchObject({ bio: 'Saved from the button' });
  await expect(page.getByText('Your account settings were saved.')).toBeVisible();
  await expect(settings).toBeVisible();
  await expect(settings.getByLabel('Bio')).toHaveValue('Saved from the button');
  await expect(settings.getByRole('button', { name: 'Save changes' })).toBeDisabled();

  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Unsaved changes' })).toBeHidden();
});

test('U34: a phone the server cannot parse is refused with its message and nothing is saved; a corrected one saves', async ({ page }) => {
  const settings = await openAccountSettings(page);
  await settings.getByLabel('Phone number').fill('555-0100');

  const refused = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/profile'));
  await settings.getByRole('button', { name: 'Save changes' }).click();
  expect((await refused).status()).toBe(400);
  await expect(settings.getByText('That phone number doesn’t look right. Check it and try again.')).toBeVisible();
  await expect(page.getByText('Your account settings were saved.')).toBeHidden();
  await expect(settings).toBeVisible();

  await settings.getByLabel('Phone number').fill('0901234567');
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/profile'));
  await settings.getByRole('button', { name: 'Save changes' }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByText('Your account settings were saved.')).toBeVisible();
});

test('ACCOUNT-8: a blank first name is not sent; the field shows the error and the prompt Save returns to it', async ({ page }) => {
  let saves = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/profile')) saves += 1;
  });
  const settings = await openAccountSettings(page);
  const firstName = settings.getByLabel('First name');
  await firstName.fill('');

  await settings.getByRole('button', { name: 'Save changes' }).click();
  await expect(settings.getByText('Your first name can’t be empty.')).toBeVisible();
  await expect(firstName).toBeFocused();

  // The same refusal from the unsaved-changes prompt: it closes so the field's error is the thing on screen.
  await page.keyboard.press('Escape');
  const prompt = page.getByRole('dialog', { name: 'Unsaved changes' });
  await prompt.getByRole('button', { name: 'Save changes' }).click();
  await expect(prompt).toBeHidden();
  await expect(settings.getByText('Your first name can’t be empty.')).toBeVisible();
  expect(saves).toBe(0);

  await firstName.fill('Lan');
  await settings.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => saves).toBe(1);
});

test('AUTH-21: a leading space is ignored, trailing spaces are trimmed on leaving the field and the saved value is the trimmed one', async ({ page }) => {
  let sentBody = '';
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/profile')) sentBody = request.postData() ?? '';
  });
  const settings = await openAccountSettings(page);
  const lastName = settings.getByLabel('Last name');
  await lastName.fill('');
  await lastName.pressSequentially('  Tran     ');
  await expect(lastName).toHaveValue('Tran     ');
  await settings.getByLabel('Username').focus(); // leaving the last name
  await expect(lastName).toHaveValue('Tran');

  await settings.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sentBody).toContain('"lastName":"Tran"');
});

test('U35: emptying the country can be saved: Save is enabled, the request clears it, nothing is left unsaved, and the profile dialog is not opened', async ({ page }) => {
  const settings = await openAccountSettings(page);
  const country = settings.getByLabel('Country');
  const saveButton = settings.getByRole('button', { name: 'Save changes' });
  // The mock profile starts without a country: save one first, so that there is something to clear.
  // Singapore (id 2) has no default language: Vietnam would also switch the language to Vietnamese when the languages
  // list has loaded in time, and the UI with it, which made this test pass or fail on timing (CI, BASELINE-UPDATE-7).
  await country.selectOption('2');
  const first = page.waitForRequest((request) => request.method() === 'PUT' && request.url().includes('/profile'));
  await saveButton.click();
  expect((await first).postDataJSON()).toMatchObject({ countryId: 2 });
  await expect(saveButton).toBeDisabled();

  await country.selectOption('');
  await expect(saveButton).toBeEnabled();
  const second = page.waitForRequest((request) => request.method() === 'PUT' && request.url().includes('/profile'));
  await saveButton.click();

  const body = (await second).postDataJSON();
  expect(body).toMatchObject({ clearCountry: true });
  expect(body.countryId).toBeUndefined();
  await expect(country).toHaveValue('');
  await expect(saveButton).toBeDisabled();

  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Unsaved changes' })).toBeHidden();
  await expect(page.getByRole('dialog', { name: /complete your profile/i })).toBeHidden();
});

test('U35 follow-up: a country with a default language sets the language when none is stored, saves it, and the UI follows', async ({ page }) => {
  const settings = await openAccountSettings(page);
  // The reference lists load in the background: wait until the Vietnamese option exists, the rule needs it.
  await expect(settings.getByLabel('Language').getByRole('option', { name: 'Tiếng Việt' })).toBeAttached();
  await expect(settings.getByLabel('Country').getByRole('option', { name: 'Vietnam' })).toBeAttached();

  await settings.getByLabel('Country').selectOption('1');
  await expect(settings.getByLabel('Language')).toHaveValue('vi');

  const save = page.waitForRequest((request) => request.method() === 'PUT' && request.url().includes('/preferences'));
  await settings.getByRole('button', { name: 'Save changes' }).click();
  expect((await save).postDataJSON()).toMatchObject({ language: 'vi' });
  await expect(page.getByRole('dialog', { name: 'Cài đặt tài khoản' })).toBeVisible();
});
