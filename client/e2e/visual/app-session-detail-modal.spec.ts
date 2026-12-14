import type { Locator, Page } from '@playwright/test';
import { seedAuthenticatedSession, pickSportPill } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-SESSION-12: dialog-scoped visual regression for SessionDetailModal, matching
 * app-post-modal.spec.ts (FEED-11)'s harness shape — `page.getByRole('dialog')`, not full-page
 * (the dimmed backdrop behind it is Matches/Home Feed/Groups content already covered by their own
 * full-page specs), across the standard 3 breakpoints.
 *
 * 8 states, all reached via real seeded MSW data or a live click, never a Storybook-style direct
 * prop injection:
 *  - not-joined: mockDiscoverableSession, fresh (never joined).
 *  - already-joined: mockGroupSession — seeded JOINED for mockUser (CLIENT-SESSION-23: /upcoming is
 *    participant-scoped, so the mock backend now starts the fixture user joined on it; it used to be
 *    joined live via the card's Join button first).
 *  - invited: mockInvitedSession — mockUser's own pre-seeded INVITED row (new fixture; this mock
 *    backend has no second live identity to actually invite as, same "pre-seed the other side"
 *    precedent as mockSessionJoinRequest for the approval-queue state below).
 *  - requested: mockRequestedSession — mockUser's own pre-seeded REQUESTED row (new fixture, same
 *    reasoning).
 *  - approval-queue: mockOwnedGroupSession ("Ladder night") — already has 2 pre-seeded REQUESTED
 *    rows from other users; mockUser is the group owner (canManage).
 *  - discussion: mockSession — pre-seeded with one user comment (CLIENT-SESSION-8) and one
 *    SESSION_SYSTEM entry (CLIENT-SESSION-13), so the crop covers both row kinds.
 *  - cancelled: mockCancelledSession (new fixture, pre-set status CANCELLED) — SessionDetailModal's
 *    Cancel session button was removed entirely (CLIENT-SESSION-10), so there is no live UI path
 *    left to reach a CANCELLED session from a fresh SCHEDULED one. CLIENT-SESSION-23: it is a
 *    History row now, so it is reached by expanding its "Aug 7, 2026 (1)" date row.
 *  - preparing (CLIENT-SESSION-23): mockPreparingSession ("Court booking pending", Badminton) — a
 *    PREPARING standalone session mockUser created with neither location nor fee, so as creator (`canManage`)
 *    the dialog shows "Complete session setup". The coverage gap CLIENT-SESSION-21 left: this state
 *    (and the PREPARING status colour) had Storybook + Vitest only, no Playwright baseline.
 *
 * "Pickleball" pill: /matches defaults to the caller's first sport profile (Badminton,
 * CLIENT-SESSION-29 dropped the "All" pill), and mockSession/mockOwnedGroupSession/
 * mockCancelledSession are Pickleball — the discussion, approval-queue and cancelled states
 * therefore switch pills first. mockPreparingSession is Badminton (see its fixture note), so the
 * preparing state needs no switch.
 *
 * Clock frozen at the same instant as every other visual-regression spec in this suite, for
 * consistency (formatRelativeTime determinism — this modal renders "starts in..."-style relative
 * text for scheduledStart).
 */

const FROZEN_TIME = new Date('2026-07-07T19:00:00');
const breakpoints = [375, 768, 1280] as const;

/**
 * The mock builds season dates from the real today; the dates line is hidden (it keeps its place), the name and buttons stay.
 * A hidden line still takes its width, so its text is first pinned to a fixed string: with the real dates the footer wrapped
 * differently from one day to the next (the 375px approval-queue image changed between 2026-12-10 and 2026-12-14).
 */
async function hideSeasonDates(dialog: Locator) {
  const dates = dialog.getByTestId('season-hint').locator(':scope > span').nth(1);
  await dates.evaluate((element) => {
    const node = element as unknown as { childNodes: ArrayLike<{ nodeType: number; nodeValue: string }>; style: object };
    for (const child of Array.from(node.childNodes)) if (child.nodeType === 3) child.nodeValue = 'Dec 4, 2026 – Jan 3, 2027';
    Object.assign(node.style, { visibility: 'hidden' });
  });
}

/** The dialog's scrollable parts (the body scrolls inside the dialog), as one expression: the tallest scrollHeight, 0 if none scrolls. */
const BODY_HEIGHT = `(() => { const d = document.querySelector('[role=dialog]'); return Math.max(0, ...[d, ...d.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible').map((e) => e.scrollHeight)); })()`;
const SCROLL_TO_TOP = `(() => { const d = document.querySelector('[role=dialog]'); for (const e of [d, ...d.querySelectorAll('*')]) if (e.scrollTop) e.scrollTop = 0; })()`;

/**
 * The preparing state's body is a scroll container that a focus scroll leaves scrolled (9px at 768, 81px at 375) and whose Players section
 * grows by 17px when the participants load, so the crop moved between runs (BASELINE-UPDATE-3, -5). As a backstop to the wait for the
 * host row, wait until its height has held for three reads, then put it back at the top.
 */
async function settleDialogBody(page: Page) {
  let last = -1;
  let steady = 0;
  await expect
    .poll(async () => {
      const height = await page.evaluate<number>(BODY_HEIGHT);
      steady = height === last ? steady + 1 : 0;
      last = height;
      return steady;
    }, { intervals: [200], timeout: 8000 })
    .toBeGreaterThanOrEqual(3);
  await page.evaluate(SCROLL_TO_TOP);
}

for (const width of breakpoints) {
  test(`session detail modal — not-joined @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/matches');

    await page.getByRole('button', { name: /Weekend 5-a-side — View details/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Weekend 5-a-side' });
    await expect(dialog.getByRole('button', { name: 'Join' })).toBeVisible();
    await page.evaluate('document.activeElement && document.activeElement.blur()');
    await page.evaluate('document.fonts.ready');

    await expect(dialog).toHaveScreenshot(`session-detail-not-joined-${width}.png`);
  });

  test(`session detail modal — already-joined @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/matches');

    await expect(page.getByRole('button', { name: /Friday 5-a-side — Leave/ })).toBeVisible();
    await page.getByRole('button', { name: /Friday 5-a-side — View details/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Friday 5-a-side' });
    await expect(dialog.getByRole('button', { name: 'Leave' })).toBeVisible();
    await page.evaluate('document.activeElement && document.activeElement.blur()');
    await page.evaluate('document.fonts.ready');

    await hideSeasonDates(dialog);
    await expect(dialog).toHaveScreenshot(`session-detail-already-joined-${width}.png`);
  });

  test(`session detail modal — invited (Accept/Decline) @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/matches');

    await page.getByRole('button', { name: /Tuesday drop-in — View details/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Tuesday drop-in' });
    await expect(dialog.getByRole('button', { name: 'Accept' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Decline' })).toBeVisible();
    await page.evaluate('document.activeElement && document.activeElement.blur()');
    await page.evaluate('document.fonts.ready');

    await expect(dialog).toHaveScreenshot(`session-detail-invited-${width}.png`);
  });

  test(`session detail modal — requested (pending approval) @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/matches');

    await page.getByRole('button', { name: /Wednesday scrimmage — View details/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Wednesday scrimmage' });
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await page.evaluate('document.activeElement && document.activeElement.blur()');
    await page.evaluate('document.fonts.ready');

    await expect(dialog).toHaveScreenshot(`session-detail-requested-${width}.png`);
  });

  test(`session detail modal — approval-queue (owner view) @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/matches');

    await pickSportPill(page, 'Pickleball');
    await page.getByRole('button', { name: /Ladder night — View details/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Ladder night' });
    await expect(dialog.getByRole('region', { name: 'Waiting for approval' })).toBeVisible();
    await expect(dialog.getByText('Alex Chen')).toBeVisible();
    await page.evaluate('document.activeElement && document.activeElement.blur()');
    await page.evaluate('document.fonts.ready');

    await hideSeasonDates(dialog);
    await expect(dialog).toHaveScreenshot(`session-detail-approval-queue-${width}.png`);
  });

  test(`session detail modal — discussion @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/matches');

    await pickSportPill(page, 'Pickleball');
    await page.getByRole('button', { name: /Sunday pickup run — View details/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Sunday pickup run' });
    await expect(dialog.getByRole('region', { name: 'Discussion' })).toBeVisible();
    await expect(dialog.getByText('What time are we meeting at the courts?')).toBeVisible();
    // CLIENT-SESSION-13: assert the system entry is actually in the crop rather than trusting the
    // screenshot to have caught it — a fixture regression would otherwise silently produce a
    // baseline missing the row it exists to cover.
    await expect(dialog.getByText('Priya Shah joined the session')).toBeVisible();
    await page.evaluate('document.activeElement && document.activeElement.blur()');
    await page.evaluate('document.fonts.ready');

    await expect(dialog).toHaveScreenshot(`session-detail-discussion-${width}.png`);
  });

  test(`session detail modal — cancelled @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/matches');

    await pickSportPill(page, 'Pickleball');
    await page.getByRole('region', { name: 'History' }).getByRole('button', { name: 'Expand Aug 7, 2026 (1)' }).click();
    await page.getByRole('button', { name: /Monday night run — View details/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Monday night run' });
    await expect(dialog.getByText('Court unavailable due to maintenance.')).toBeVisible();
    // canJoinOrLeave gates the whole action area off for CANCELLED — callerParticipation is null
    // here, so the only button that could otherwise render is "Join"; its absence proves the gate.
    await expect(dialog.getByRole('button', { name: 'Join' })).toHaveCount(0);
    await page.evaluate('document.activeElement && document.activeElement.blur()');
    await page.evaluate('document.fonts.ready');

    await expect(dialog).toHaveScreenshot(`session-detail-cancelled-${width}.png`);
  });

  test(`session detail modal — preparing / complete setup (creator view) @ ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(FROZEN_TIME);
    await page.setViewportSize({ width, height: 900 });
    await seedAuthenticatedSession(page, '/matches');

    await page.getByRole('button', { name: /Court booking pending — View details/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Court booking pending' });
    // CLIENT-SESSION-34: the host sees the editable sections, the notice of what is still missing, and the
    // footer button that stays disabled until nothing is.
    await expect(dialog.getByText('Still missing:')).toBeVisible();
    await expect(dialog.getByText('location, fee, duration')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Mark it scheduled' })).toBeDisabled();
    // The Players section reads "Loading…" (64px) until the participants arrive, then lists the host (81px): the crop must not be taken in between.
    await expect(dialog.getByText('(host, you)')).toBeVisible();
    await page.evaluate('document.activeElement && document.activeElement.blur()');
    await page.evaluate('document.fonts.ready');
    await settleDialogBody(page);

    await expect(dialog).toHaveScreenshot(`session-detail-preparing-${width}.png`);
  });
}
