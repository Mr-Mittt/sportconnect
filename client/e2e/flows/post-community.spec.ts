import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * FEED-13 / FEED-16 (post-impl B9): the composer's sport and location chips, (the Home feed itself uses the profile's place, with no selector). The fixture account has a sport
 * profile but no country on its profile, so the location starts empty: clicking it lists the countries first, then that country's regions. The
 * request bodies and query strings are what the server (B9) checks, so they are read off the wire here.
 */

test('Home Feed — aim a post at a region, clear the sport, and choose the feed community (FEED-13, FEED-16)', async ({ page }) => {
  test.setTimeout(90000);
  const feedRequests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'GET' && request.url().includes('/api/posts/feed')) feedRequests.push(request.url());
  });
  await seedAuthenticatedSession(page);
  const composer = page.getByRole('textbox', { name: 'Create a post' });
  const composerSport = page.getByTestId('post-sport-trigger');
  const composerLocation = page.getByTestId('post-community-trigger');

  await test.step('1. the sport chip follows the Home pill and the location is empty (no country on the profile): the feed asks for no community', async () => {
    await expect(composerSport).not.toHaveText('Tag sport');
    await expect(composerLocation).toHaveText('Location');
    await expect(composerLocation).toBeEnabled();
    expect(feedRequests.length).toBeGreaterThan(0);
    expect(feedRequests.every((url) => !url.includes('countryId'))).toBe(true);
  });

  await test.step('2. Location lists the countries, then the regions of the one picked, and the chip reads "{country}-{region}"', async () => {
    await composerLocation.click();
    await page.getByTestId('post-community-options').getByRole('button', { name: 'Vietnam' }).click();
    await page.getByTestId('post-community-options').getByRole('button', { name: 'Hanoi' }).click();
    await expect(composerLocation).toHaveText('Vietnam-Hanoi');
  });

  await test.step('3. the post goes out with its sport, country and region', async () => {
    await composer.fill('Open court tonight at 7');
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/posts'));
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    const body = (await sent).postDataJSON() as Record<string, unknown>;
    expect(body.sportId).toEqual(expect.any(Number));
    expect(body.targetCountryId).toBe(1);
    expect(body.targetRegionId).toBe(101);
    await expect(page.getByRole('article').first()).toContainText('Open court tonight at 7');
    // After posting, both chips go back to their defaults (the pill's sport, the profile's place: none).
    await expect(composerLocation).toHaveText('Location');
  });

  await test.step('4. clearing the sport with its red cross disables the location chip, and the post carries no target', async () => {
    await composerLocation.click();
    await page.getByTestId('post-community-options').getByRole('button', { name: 'Vietnam' }).click();
    await page.getByTestId('post-community-options').getByRole('button', { name: 'Vietnam', exact: true }).click();
    await expect(composerLocation).toHaveText('Vietnam');
    await page.getByTestId('post-sport-clear').click();
    await expect(composerSport).toHaveText('Tag sport');
    await expect(composerLocation).toBeDisabled();
    await composer.fill('A post with no sport');
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/posts'));
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    const body = (await sent).postDataJSON() as Record<string, unknown>;
    expect(body.sportId).toBeUndefined();
    expect(body.targetCountryId).toBeUndefined();
    expect(body.targetRegionId).toBeUndefined();
  });
});
