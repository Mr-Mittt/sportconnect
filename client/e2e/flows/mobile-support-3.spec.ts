import type { Locator } from '@playwright/test';
import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-MOBILE-SUPPORT-3 at 375px: the TopBar and main nav stay pinned while the page scrolls, the headers shrink (40px
 * avatar, info under it, icon-only Edit profile), the pills and tabs are one scrolling line, and the group Chat tab fills the
 * screen without the right rail or the "Next session" shortcut. The Profile item of the Account menu is checked on both widths.
 */
/** The vertical centre of an element: items in one row share it even when their borders make their heights differ by a pixel. */
async function centreY(locator: Locator): Promise<number> {
  const box = (await locator.boundingBox())!;
  return Math.round(box.y + box.height / 2);
}

test.describe('375px', () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test('the TopBar and the main nav stay at the top after the page scrolls', async ({ page }) => {
    await seedAuthenticatedSession(page, '/');
    const nav = page.getByRole('navigation').first();
    // String form: the e2e tsconfig has no DOM lib. The mock feed is short, so make the page tall enough to scroll first.
    await page.evaluate(
      "(() => { const s = document.createElement('div'); s.style.height = '3000px'; document.body.appendChild(s); window.scrollTo(0, 600); })()",
    );
    await expect.poll(() => page.evaluate<number>('window.scrollY')).toBeGreaterThan(0);

    const box = await nav.boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeLessThan(80);
    await expect(page.getByRole('button', { name: 'Your account' })).toBeInViewport();
  });

  test('Profile — 80px avatar, icon-only Edit profile keeps its name, tabs are one scrolling line', async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, '/profile');

    const edit = page.getByRole('button', { name: 'Edit profile' });
    await expect(edit).toBeVisible();
    expect((await edit.boundingBox())!.width).toBeLessThan(48); // the text is not drawn

    const avatar = page.locator('span.rounded-full.border-surface-2').first();
    const avatarBox = await avatar.boundingBox();
    expect(Math.round(avatarBox!.width)).toBe(80);
    expect(Math.round(avatarBox!.height)).toBe(80);

    const tabs = page.getByRole('tab');
    const ys = new Set<number>();
    for (const tab of await tabs.all()) ys.add(await centreY(tab));
    expect(ys.size).toBe(1); // every tab on one line
  });

  test('Groups — the pills and tabs are one line; the Chat tab has no rail and no shortcut and opens the chat in a dialog', async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, '/groups');
    const switcher = page.getByRole('group', { name: 'Group filter' });
    await switcher.getByRole('button', { name: /Friday Night Football/ }).click();

    const pillYs = new Set<number>();
    for (const pill of await switcher.getByRole('button').all()) pillYs.add(await centreY(pill));
    expect(pillYs.size).toBe(1);

    await page.getByRole('tab', { name: 'Chat' }).click();
    await expect(page.getByRole('region', { name: 'Upcoming sessions' })).toBeHidden();
    await expect(page.getByText('Next session')).toBeHidden();

    // CLIENT-MOBILE-SUPPORT-4: the chat is a dialog that fits the screen; closing it returns to the Posts tab.
    const chat = page.getByRole('dialog', { name: 'Friday Night Football' });
    const composer = chat.getByLabel('Message the group', { exact: true });
    await expect(composer).toBeVisible();
    const box = await composer.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(800);
    await chat.getByRole('button', { name: 'Close' }).click();
    await expect(chat).toBeHidden();
    await expect(page.getByRole('tab', { name: 'Posts' })).toHaveAttribute('aria-selected', 'true');
  });

  for (const path of ['/', '/groups', '/profile', '/matches', '/friends']) {
    test(`${path} — 4px between the header and the page content`, async ({ page }) => {
      await seedAuthenticatedSession(page, path);
      await expect(page.getByRole('navigation').first()).toBeVisible();
      const gap = await page.evaluate<number>(
        "document.querySelector('main').getBoundingClientRect().top - document.querySelector('nav').getBoundingClientRect().bottom",
      );
      expect(Math.round(gap)).toBe(4);
    });
  }

  for (const path of ['/', '/groups', '/profile']) {
    test(`${path} — the hidden sport pill row leaves no empty gap`, async ({ page }) => {
      await seedAuthenticatedSession(page, path);
      await expect(page.getByRole('button', { name: 'Choose sport' })).toBeVisible(); // the dropdown is in the header
      const gap = await page.evaluate<string>(
        "(() => { const w = document.querySelector('[aria-label=\"Sport filter\"]').parentElement; const c = getComputedStyle(w); return c.marginBottom + '/' + w.getBoundingClientRect().height; })()",
      );
      expect(gap).toBe('0px/0');
    });
  }

  test('Account menu — Profile opens /profile', async ({ page }) => {
    await seedAuthenticatedSession(page, '/groups');
    await page.getByRole('button', { name: 'Your account' }).click();
    await page.getByRole('menuitem', { name: 'Profile' }).click();
    await expect(page).toHaveURL(/\/profile$/);
  });
});

test.describe('1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('Account menu — Profile opens /profile, and the bars are not pinned', async ({ page }) => {
    await seedAuthenticatedSession(page, '/groups');
    await expect(page.getByRole('navigation').first()).toBeVisible(); // rendered before the style is read
    expect(
      await page.evaluate<string>(
        "getComputedStyle(document.querySelector('nav').parentElement).position",
      ),
    ).toBe('static');
    await page.getByRole('button', { name: 'Your account' }).click();
    await page.getByRole('menuitem', { name: 'Profile' }).click();
    await expect(page).toHaveURL(/\/profile$/);
  });
});
