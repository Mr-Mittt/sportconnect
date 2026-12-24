import { seedAuthenticatedSession, seedUserInRegionOnNextLoad } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

// SPORT-20: the line under the wordmark (Country – Region · N) follows the page's sport.
test('the region line shows the active sport count, follows a sport change and is hidden without a sport selector', async ({
  page,
  mockSessionId,
}) => {
  await seedUserInRegionOnNextLoad(mockSessionId);
  await seedAuthenticatedSession(page);
  await expect(page.getByRole('heading', { name: 'Home Feed' })).toBeVisible();

  const line = page.getByText(/ – .+ · \d+ (players?|shuttlers?)$/);
  await expect(line).toBeVisible();
  await expect(line).toContainText('Vietnam – Ho Chi Minh City · ');
  const first = await line.innerText();

  // Another sport → another count.
  const pills = page.getByRole('group', { name: /sport/i }).getByRole('button', { pressed: false });
  await pills.first().click();
  await expect(line).not.toHaveText(first);

  // A page without a sport selector (Friends) hides it.
  await page.getByRole('button', { name: 'Friends' }).click();
  await expect(page.getByRole('heading', { name: 'Friends' })).toBeVisible();
  await expect(page.getByText(/ – .+ · \d+ (players?|shuttlers?)$/)).toHaveCount(0);
});

test('a user with no region sees no line', async ({ page }) => {
  await seedAuthenticatedSession(page);
  await expect(page.getByRole('heading', { name: 'Home Feed' })).toBeVisible();
  await expect(page.getByText(/ – .+ · \d+ (players?|shuttlers?)$/)).toHaveCount(0);
});
