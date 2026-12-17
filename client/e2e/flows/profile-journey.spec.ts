import { fileURLToPath } from 'node:url';
import {
  seedAuthenticatedSession,
  seedSoftDeletedSportProfileOnNextLoad,
} from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * PROFILE-8: the `/profile` page's E2E journey (PROFILE_PAGE_DESIGN.md /
 * this ticket's own "What ships" script) — header/bio, SportSwitcher,
 * posting from the composer, the comment modal, Settings tab save (both a
 * base field and a `SportAttributesFields` attribute), Edit Profile save,
 * and the Memories placeholder. Network mocked via MSW (`seedAuthenticatedSession`),
 * same shape as every other `*-journey.spec.ts` in this directory.
 *
 * This is the first ticket to exercise two mutation handlers that didn't
 * exist before this ticket (PROFILE-7 only ever needed the GET side of both):
 * `PUT /api/sports/profiles/:profileId` (e2e/mocks/handlers/sport.ts) and
 * `PUT /api/users/:userId/profile` (e2e/mocks/handlers/friends.ts, now
 * backed by a session-scoped `myProfileState` instead of the fixed
 * `mockMyProfile` constant PROFILE-7 introduced).
 *
 * Fixtures: mockUser ("Jordan Lee") holds two sport profiles — Badminton
 * (sportId 1, skillLevel 'intermediate', the page's default active pill,
 * the one sport with a real attribute schema: `racketBrand`/"Racket brand"
 * (STRING) and `ownedRackets`/"Rackets you own" (`DEFINITION_LIST` of
 * `Racket` records — CLIENT-SESSION-19's add-via-modal path)) and Pickleball
 * (sportId 3, skillLevel 'beginner', no attribute schema — sport.ts's own
 * fixture comment). mockPost/mockGroupPost are both Jordan Lee's own
 * Badminton posts (via GET /api/posts/mine, PROFILE-7). mockMyProfile
 * (e2e/mocks/fixtures.ts) is Jordan Lee's own full profile row.
 */

test('Profile journey', async ({ page, context }) => {
  await test.step('1. load — header/bio render, Posts tab is the default, both own posts show', async () => {
    await seedAuthenticatedSession(page, '/profile');
    await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
    // .first() — "Jordan Lee" also appears as the author name on both own posts below.
    await expect(page.getByText('Jordan Lee').first()).toBeVisible();
    // CLIENT-REF-3: mockMyProfile's regionId is null (unmatched legacy 'city' text) — no
    // fallback to it (user decision), so the handle line is just the username until step 6 sets
    // a real region.
    await expect(page.getByText('@jordanlee')).toBeVisible();
    await expect(
      page.getByText('Weekend warrior. Badminton on Saturdays, pickleball whenever the courts are free.'),
    ).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Posts', selected: true })).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(2);
  });

  await test.step('2. SportSwitcher — Pickleball has no own posts (empty state), switching back to Badminton restores them', async () => {
    await page.getByRole('button', { name: 'Pickleball', exact: true }).click();
    await expect(page.getByText('No posts yet for this sport.')).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(0);

    await page.getByRole('button', { name: 'Badminton', exact: true }).click();
    await expect(page.getByRole('article')).toHaveCount(2);
  });

  await test.step('3. post from the composer — appears first in the list, tagged with the active sport', async () => {
    const composer = page.getByLabel('Create a post');
    await composer.fill('First post from the profile page!');
    await page.getByRole('button', { name: 'Post', exact: true }).click();

    await expect(page.getByRole('article')).toHaveCount(3);
    await expect(page.getByRole('article').first()).toContainText('First post from the profile page!');
  });

  await test.step('4. comment modal — opens empty, adding a comment shows it and bumps the count', async () => {
    const newPost = page.getByRole('article').first();
    await newPost.getByRole('button', { name: 'View comments' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('No comments yet. Be the first to comment!')).toBeVisible();

    await dialog.getByLabel('Add a comment').fill('Nice first post!');
    await dialog.getByRole('button', { name: 'Post' }).first().click();
    await expect(dialog.getByText('Nice first post!')).toBeVisible();

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).not.toBeVisible();
    await expect(newPost.getByRole('button', { name: 'View comments' })).toContainText('1');
  });

  await test.step('5. Settings tab — editing skillLevel + a SportAttributesFields attribute persists', async () => {
    await page.getByRole('tab', { name: 'Settings' }).click();
    await expect(page.getByLabel('Skill level')).toHaveValue('intermediate');

    const saveButton = page.getByRole('button', { name: 'Save changes' });
    await expect(saveButton).toBeDisabled();

    await page.getByLabel('Skill level').selectOption('advanced');
    await page.getByLabel('Racket brand').fill('Yonex');
    await expect(saveButton).toBeEnabled();
    await saveButton.click();

    await expect(saveButton).toBeDisabled();
    await expect(page.getByLabel('Skill level')).toHaveValue('advanced');
    await expect(page.getByLabel('Racket brand')).toHaveValue('Yonex');
  });

  await test.step('5b. Settings tab — CLIENT-SESSION-19: add a DEFINITION_LIST entry ("Rackets you own") via the shared Add modal, and it persists', async () => {
    const saveButton = page.getByRole('button', { name: 'Save changes' });
    await expect(saveButton).toBeDisabled();

    // { exact: true } — a substring match also hits the SportSwitcher's "Add sport" pill.
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const addDialog = page.getByRole('dialog');
    await expect(addDialog).toBeVisible();
    await addDialog.getByLabel('Model').fill('Yonex Astrox 99 Pro');
    await addDialog.getByLabel('Weight (g)').fill('90');
    await addDialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(addDialog).not.toBeVisible();

    await expect(page.getByText('Item 1')).toBeVisible();
    await expect(page.getByLabel('Model')).toHaveValue('Yonex Astrox 99 Pro');
    await expect(saveButton).toBeEnabled();
    await saveButton.click();

    await expect(saveButton).toBeDisabled();
    await expect(page.getByText('Item 1')).toBeVisible();
    await expect(page.getByLabel('Model')).toHaveValue('Yonex Astrox 99 Pro');
  });

  await test.step('6. Edit Profile modal — avatar/cover are uploads (CLIENT-MEDIA-1): pick, crop the frame, upload, save sends only the cover mediaId', async () => {
    await page.getByRole('button', { name: 'Edit profile' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit profile' });
    await expect(dialog.getByRole('button', { name: 'Change Avatar' })).toBeVisible();
    // Everything else moved to Account settings.
    await expect(dialog.getByLabel('First name')).toHaveCount(0);
    await expect(dialog.getByLabel('Bio')).toHaveCount(0);

    await dialog.getByLabel('Cover file').setInputFiles(fileURLToPath(new URL('../mocks/assets/crop-test-picture.png', import.meta.url)));

    // The crop dialog shows the picture with a frame over it, inside the picture.
    const crop = page.getByRole('dialog', { name: 'Adjust Cover' });
    const picture = crop.getByTestId('crop-image');
    const frame = crop.getByTestId('crop-selection');
    await expect(picture).toBeVisible();
    await expect(frame).toBeVisible();
    const pictureBox = (await picture.boundingBox())!;
    const frameBox = (await frame.boundingBox())!;
    expect(frameBox.x).toBeGreaterThanOrEqual(pictureBox.x - 1);
    expect(frameBox.x + frameBox.width).toBeLessThanOrEqual(pictureBox.x + pictureBox.width + 1);
    // The dashed avatar guide sits inside the frame's left part, a third of it hanging below the frame's bottom edge.
    const guide = (await crop.getByTestId('crop-avatar-guide').boundingBox())!;
    expect(guide.x).toBeGreaterThan(frameBox.x);
    expect(guide.x + guide.width).toBeLessThan(frameBox.x + frameBox.width / 2);
    expect(guide.y + guide.height).toBeGreaterThan(frameBox.y + frameBox.height);
    expect(guide.y).toBeLessThan(frameBox.y + frameBox.height);
    expect(frameBox.width / frameBox.height).toBeCloseTo(3, 1);

    // The slider zooms the picture; the frame keeps its size on screen.
    await crop.getByRole('slider').fill('2');
    await expect.poll(async () => (await picture.boundingBox())!.width).toBeGreaterThan(pictureBox.width * 1.9);
    const zoomedFrame = (await frame.boundingBox())!;
    expect(zoomedFrame.width).toBeCloseTo(frameBox.width, -1);

    // Dragging moves the frame over the picture; the picture does not move.
    const before = { frame: (await frame.boundingBox())!, picture: (await picture.boundingBox())! };
    await page.mouse.move(before.frame.x + before.frame.width / 2, before.frame.y + before.frame.height / 2);
    await page.mouse.down();
    await page.mouse.move(before.frame.x + before.frame.width / 2 - 20, before.frame.y + before.frame.height / 2 + 15, { steps: 5 });
    await page.mouse.up();
    const after = { frame: (await frame.boundingBox())!, picture: (await picture.boundingBox())! };
    const offset = (box: { frame: { x: number; y: number }; picture: { x: number; y: number } }) => ({
      x: box.frame.x - box.picture.x,
      y: box.frame.y - box.picture.y,
    });
    expect(offset(after).x).toBeLessThan(offset(before).x - 5);
    expect(offset(after).y).toBeGreaterThan(offset(before).y + 5);

    await crop.getByRole('button', { name: 'Use this crop' }).click();
    await expect(dialog.getByText('Ready. Save to apply.')).toBeVisible();

    const profileUpdateRequest = page.waitForRequest(
      (request) => request.url().includes('/api/users/') && request.url().includes('/profile') && request.method() === 'PUT',
    );
    await dialog.getByRole('button', { name: 'Save changes' }).click();

    const body = (await profileUpdateRequest).postDataJSON() as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['coverMediaId']);
    expect(body.coverMediaId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(dialog).not.toBeVisible();
  });

  await test.step('7. Account settings modal (avatar dropdown) — bio, Country/Region/Language via "Use my current location", save, header + UI language update', async () => {
    // Matches reference.ts's COORDINATES_TEST_LATITUDE/LONGITUDE, resolving to Vietnam +
    // Ho Chi Minh City (id 102) with source COORDINATES — same fixture signup-locale.spec.ts uses.
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 10.7769, longitude: 106.7009 });

    await page.getByRole('button', { name: 'Your account' }).click();
    await page.getByRole('menuitem', { name: 'Account settings' }).click();
    const dialog = page.getByRole('dialog', { name: 'Account settings' });
    await expect(dialog.getByLabel('First name')).toHaveValue('Jordan');
    // No legacy-country hint (removed 2026-12-16): mockMyProfile.countryId is null but .country still holds old
    // free text, and the select is just empty.
    await expect(dialog.getByText(/Currently set to/)).toBeHidden();
    await expect(dialog.getByLabel('Country')).toHaveValue('');

    const bioField = dialog.getByLabel('Bio');
    await bioField.fill('Now coaching weekend badminton clinics too.');
    // ACCOUNT-2: gender is a closed MALE/FEMALE set; the mock PUT rejects anything else like U20.
    await dialog.getByLabel('Gender').selectOption('FEMALE');

    // CLIENT-REF-3: countryId/regionId/languageCode all start untouched (mockMyProfile has none
    // set) — a single "Use my current location" click fills Country/Region and, since language
    // was never explicitly touched, also the resolved default language.
    await page.getByRole('button', { name: /use my current location/i }).click();
    await expect(dialog.getByLabel('Region')).toHaveValue('102'); // Ho Chi Minh City
    await expect(dialog.getByLabel('Language')).toHaveValue('vi');

    const profileUpdateRequest = page.waitForRequest(
      (request) => request.url().includes('/api/users/') && request.url().includes('/profile') && request.method() === 'PUT',
    );
    await dialog.getByRole('button', { name: 'Save changes' }).click();

    const request = await profileUpdateRequest;
    const body = request.postDataJSON() as {
      countryId?: number;
      regionId?: number;
      gender?: string;
      location?: { latitude: number; longitude: number };
    };
    expect(body.countryId).toBe(1);
    expect(body.regionId).toBe(102);
    expect(body.gender).toBe('FEMALE');
    expect(body.location).toEqual({ latitude: 10.7769, longitude: 106.7009 });

    // ACCOUNT-3: a save confirms with a toast and keeps Account settings open. Closing it afterwards
    // must not prompt, even though country/region/language were touched (the edit flags reset on save).
    // The saved language (vi) flips the UI locale before the toast and dialog title render, so match both.
    const settingsDialog = page.getByRole('dialog', { name: /Account settings|Cài đặt tài khoản/ });
    await expect(page.getByText(/Your account settings were saved\.|Đã lưu cài đặt tài khoản của bạn\./)).toBeVisible();
    await expect(settingsDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /Unsaved changes|Thay đổi chưa lưu/ })).toBeHidden();
    await expect(settingsDialog).not.toBeVisible();
    await expect(page.getByText('Now coaching weekend badminton clinics too.')).toBeVisible();
    // ProfileHeader now shows the newly-set region — no more legacy-city fallback.
    await expect(page.getByText('@jordanlee · Ho Chi Minh City')).toBeVisible();

    // The language save (PUT /users/me/preferences) switched the UI locale live — reopening
    // the modal renders its own strings translated (CLIENT-REF-3's new `profile` i18n namespace).
    await page.getByRole('button', { name: 'Tài khoản của bạn' }).click();
    await page.getByRole('menuitem', { name: 'Cài đặt tài khoản' }).click();
    const viDialog = page.getByRole('dialog', { name: 'Cài đặt tài khoản' });
    await expect(viDialog).toBeVisible();
    await expect(viDialog.getByLabel('Giới tính')).toHaveValue('FEMALE'); // persisted by the mock
    await page.keyboard.press('Escape');
    await expect(viDialog).not.toBeVisible();
  });

  await test.step('8. Memories tab — renders the ComingSoonPage placeholder', async () => {
    // CLIENT-I18N-3/6: step 7 above already left the UI locale on `vi` for the rest of this test —
    // ComingSoonPage's copy and (CLIENT-I18N-6) the Memories tab/heading are both translated.
    await page.getByRole('tab', { name: 'Kỷ niệm' }).click();
    await expect(page.getByRole('heading', { name: 'Kỷ niệm' })).toBeVisible();
    await expect(page.getByText('Sắp ra mắt.')).toBeVisible();
  });
});

/*
 * SPORT-10: the Settings tab's Active/Inactive toggle, and the Profile-page
 * SportSwitcher's muted deactivated pill routing into it.
 */
test('Settings tab — deactivate a sport, then reactivate it via the muted pill', async ({
  page,
  mockSessionId,
}) => {
  await seedSoftDeletedSportProfileOnNextLoad(mockSessionId); // Pickleball starts soft-deleted
  await seedAuthenticatedSession(page, '/profile');

  // The muted "Pickleball" pill opens the Settings tab for it, Inactive + read-only.
  await page.getByRole('button', { name: 'Pickleball' }).click();
  await expect(page.getByRole('switch', { name: /Pickleball profile: Inactive/ })).toBeVisible();
  await expect(page.getByLabel('Skill level')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();

  // Toggle → "Welcome back" confirm → reactivate.
  await page.getByRole('switch', { name: /Pickleball profile: Inactive/ }).click();
  const reDialog = page.getByRole('dialog');
  await expect(reDialog.getByText('Welcome back to Pickleball!').first()).toBeVisible();
  await reDialog.getByRole('button', { name: 'Reactivate' }).click();

  // Now Active — fields editable, and Pickleball is an active pill again.
  await expect(page.getByRole('switch', { name: /Pickleball profile: Active/ })).toBeVisible();
  await expect(page.getByLabel('Skill level')).toBeEnabled();
  await expect(
    page.getByRole('group', { name: 'Sport filter' }).getByRole('button', { name: 'Pickleball' }),
  ).not.toHaveClass(/text-text-muted/);

  // Toggle back off → "Stop playing" confirm → deactivate.
  await page.getByRole('switch', { name: /Pickleball profile: Active/ }).click();
  const offDialog = page.getByRole('dialog');
  await expect(offDialog.getByText(/hidden from your active sports/)).toBeVisible();
  await offDialog.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByRole('switch', { name: /Pickleball profile: Inactive/ })).toBeVisible();
});
