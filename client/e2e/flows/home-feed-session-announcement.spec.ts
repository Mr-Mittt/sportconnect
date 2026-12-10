import { seedAuthenticatedSession, seedSessionAnnouncementOnNextLoad } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-78: a `SESSION_ANNOUNCEMENT` post (SESSION-100) in the Home feed renders as the announcement card, with no
 * options menu, like or comment but the copy-link button, and a click opens the session's detail. The post is added to the
 * feed by `overrides.sessionAnnouncement`, so the shared 3-post feed fixture other specs count stays as it is.
 */
test('Home Feed — a session announcement card opens the session', async ({
  page,
  mockSessionId,
}) => {
  await seedSessionAnnouncementOnNextLoad(mockSessionId);
  await seedAuthenticatedSession(page);
  await page.getByRole('button', { name: 'Pickleball', exact: true }).click();

  const card = page.getByRole('article').filter({ hasText: 'New session: Friday doubles' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Priya Shah');
  await expect(card.getByRole('button', { name: 'Like' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'View comments' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Post options' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: /copy/i })).toBeVisible();

  await card.getByRole('button', { name: 'Open session: Friday doubles' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});
