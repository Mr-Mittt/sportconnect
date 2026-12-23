import { mockRateLimitedFeedback } from '../mocks/handlers/feedback.ts';
import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-FEEDBACK-1: the feedback entry and dialog. From `md` up the entry is a "Feedback" button at the right end of the
 * nav row; below `md` it is an icon button in the TopBar beside the sport slot. Exactly one is in the page at a time and both
 * open the same dialog, which posts the message with the current route as `pagePath`.
 */
test.describe('1280px: the entry is in the nav row', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('open, write, send, thank-you, close; the request carries the page path', async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, '/friends');
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await expect(nav.getByRole('button', { name: 'Feedback' })).toBeVisible();
    await expect(page.locator('header').getByRole('button', { name: 'Feedback' })).toHaveCount(0);

    await nav.getByRole('button', { name: 'Feedback' }).click();
    const dialog = page.getByRole('dialog', { name: 'Send feedback' });
    await expect(dialog.getByRole('button', { name: 'Send' })).toBeDisabled();
    await dialog.getByRole('textbox', { name: 'Your feedback' }).fill('The friends page is great');
    await expect(dialog.getByText('25 / 2000')).toBeVisible();

    const request = page.waitForRequest(
      (r) => r.url().endsWith('/api/feedback') && r.method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Send' }).click();
    expect((await request).postDataJSON()).toEqual({
      message: 'The friends page is great',
      pagePath: '/friends',
    });

    await expect(dialog.getByText('Thank you! Your feedback was sent.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();

    // a second open starts with an empty draft
    await nav.getByRole('button', { name: 'Feedback' }).click();
    await expect(page.getByRole('textbox', { name: 'Your feedback' })).toHaveValue('');
  });

  test('a rate-limited send keeps the text and shows the wait', async ({ page }) => {
    await seedAuthenticatedSession(page, '/');
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('button', { name: 'Feedback' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Send feedback' });
    await dialog.getByRole('textbox', { name: 'Your feedback' }).fill(mockRateLimitedFeedback);
    await dialog.getByRole('button', { name: 'Send' }).click();
    await expect(dialog.getByRole('alert')).toContainText('600 seconds');
    await expect(dialog.getByRole('textbox', { name: 'Your feedback' })).toHaveValue(
      mockRateLimitedFeedback,
    );
    await expect(dialog.getByRole('button', { name: 'Send' })).toBeEnabled();
  });
});

test.describe('375px: the entry is in the TopBar', () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test('the icon button is in the header, not in the nav row, and opens the same dialog', async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, '/');
    // Wait for the shell first: a count of 0 is also true while the page is still loading.
    const button = page.locator('header').getByRole('button', { name: 'Feedback' });
    await expect(button).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Home' }),
    ).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Feedback' }),
    ).toHaveCount(0);
    await button.click();
    await expect(page.getByRole('dialog', { name: 'Send feedback' })).toBeVisible();
  });
});
