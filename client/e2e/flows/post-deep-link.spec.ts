import { seedAuthenticatedSession, seedPaginatedFeedOnNextLoad } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * FEED-12: `/posts/:postId` is a real, URL-addressable route — a shared comment-thread link works even for a post the
 * viewer's feed has never fetched (paginated further than they've scrolled, or a cold load in a fresh tab).
 *
 * CLIENT-SHARE-1: the link is also readable signed out (the public shell, read-only), and a signed-in user still gets Home
 * with the post over it.
 *
 * Uses the same 21-post paginated fixture FEED-10 established (seedPaginatedFeedOnNextLoad) — post id 1980 is only
 * reachable via "Load more" on the feed's own first page.
 */

test("a signed-in user loading a shared post link sees the post over Home, even outside the feed's first page", async ({
  page,
  mockSessionId,
}) => {
  // A shared link no longer bounces a visitor through /login, so sign in first, then open the link.
  await seedAuthenticatedSession(page);
  await seedPaginatedFeedOnNextLoad(mockSessionId);
  await page.goto('/posts/1980');

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Pickup game this weekend')).toBeVisible();
  await expect(dialog.getByText('No comments yet. Be the first to comment!')).toBeVisible();

  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('group', { name: 'Sport filter' })).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();
});

test('opening comments from the feed updates the URL, and closing returns to it', async ({ page }) => {
  await seedAuthenticatedSession(page);

  const firstArticle = page.getByRole('article').first();
  await firstArticle.getByRole('button', { name: 'View comments' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/posts\/\d+$/);

  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL('/');
});

test('a signed-out visitor reads a shared post, and an action asks them to sign in', async ({ page, mockSessionId }) => {
  await seedPaginatedFeedOnNextLoad(mockSessionId);
  await page.goto('/posts/1980');

  // No redirect to /login: the public shell shows the post read-only.
  await expect(page).toHaveURL('/posts/1980');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Pickup game this weekend')).toBeVisible();

  await dialog.getByRole('button', { name: 'Like' }).click();
  await expect(page.getByText('Login required')).toBeVisible();
  await page.getByRole('button', { name: 'Got it' }).click();
  // The gate's Got it sends the visitor to /login, which hands over to the (stubbed) Keycloak sign-in page.
  await expect(page).toHaveURL(/openid-connect\/auth/);
});

test('a post the server does not show a stranger is the neutral not-available page', async ({ page }) => {
  await page.goto('/posts/999999');
  await expect(page.getByTestId('shared-unavailable')).toBeVisible();
  await expect(page.getByText('This post is not available')).toBeVisible();
});
