import {
  seedAuthenticatedSession,
  seedGroupFundNotifications,
  seedGroupMembershipNotifications,
  seedPaginatedFeedOnNextLoad,
  seedPostLikeNotification,
  seedRejectedJoinRequestNotifications,
  seedStaleAcceptedFriendNotification,
  seedUnavailableFriendRequestNotification,
} from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-NOTIF-1: the TopBar bell + dropdown journey (client/docs/BACKLOG_MVP.md §
 * CLIENT-NOTIF-1). Fixtures (`e2e/mocks/handlers/notifications.ts`'s
 * `defaultNotificationsState`): 2 unread (id 1 aggregated to 2 distinct actors
 * — Priya Shah + Hana Kim — exercising the "and 1 other" text; id 2 a single-
 * actor join-request-created), 1 already-read (id 3, join-request-approved,
 * no actor). All three point at `mockSession` ("Sunday pickup run").
 */
test('Notification bell journey', async ({ page }) => {
  await seedAuthenticatedSession(page);

  await test.step('1. unread badge shows the initial count, list not fetched yet', async () => {
    await expect(page.getByLabel('2 unread notifications')).toHaveText('2');
  });

  await test.step('2. opening the bell fetches and renders the list, aggregated text included', async () => {
    await page.getByRole('button', { name: 'Notifications' }).click();
    await expect(page.getByText('Priya Shah and 1 other commented on "Sunday pickup run"')).toBeVisible();
    await expect(page.getByText('Priya Shah requested to join "Sunday pickup run"')).toBeVisible();
    await expect(page.getByText('Your request to join "Sunday pickup run" was approved')).toBeVisible();
  });

  await test.step('3. clicking an unread row marks it read, decrements the badge, and opens the session modal in place — no navigation', async () => {
    await expect(page).toHaveURL(/^http:\/\/localhost:5174\/$/);
    await page.getByText('Priya Shah and 1 other commented on "Sunday pickup run"').click();
    await expect(page.getByRole('dialog', { name: 'Sunday pickup run' })).toBeVisible();
    // Still on Home Feed — CLIENT-NOTIF-1's shell-level modal overlays the current page rather
    // than navigating to /matches (a first draft did that; it also had a real bug — MatchesPage
    // only reads its own `?session=` search param once, at mount).
    await expect(page).toHaveURL(/^http:\/\/localhost:5174\/$/);
    await expect(page.getByLabel('1 unread notifications')).toHaveText('1');
  });

  await test.step('4. "Mark all read" clears the remaining unread row and the badge', async () => {
    await page.getByRole('dialog', { name: 'Sunday pickup run' }).getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Notifications' }).click();
    await page.getByRole('button', { name: 'Mark all read' }).click();
    await expect(page.getByRole('button', { name: 'Mark all read' })).not.toBeVisible();
    await expect(page.getByLabel(/unread notifications/)).not.toBeVisible();
  });
});

/*
 * Regression coverage for the exact bug a `/matches?session={id}` navigation had: MatchesPage's
 * own `?session=` search param is only ever read once, at mount (see MatchesPage.tsx's own
 * comment) — so navigating to that same route with a different `?session=` while already on
 * /matches silently did nothing. The shell-level modal (AppShell) sidesteps this entirely: it
 * never touches the URL, so clicking a notification works identically regardless of which page
 * — including /matches itself — the caller was already on.
 */
test('Notification bell journey — clicking a notification while already on /matches', async ({ page }) => {
  await seedAuthenticatedSession(page, '/matches');

  await page.getByRole('button', { name: 'Notifications' }).click();
  await page.getByText('Priya Shah and 1 other commented on "Sunday pickup run"').click();

  await expect(page.getByRole('dialog', { name: 'Sunday pickup run' })).toBeVisible();
  await expect(page).toHaveURL(/^http:\/\/localhost:5174\/matches$/);
});

/*
 * CLIENT-NOTIF-5: a friend-request notification (`entityType: 'USER'`, U13) is the one type that
 * navigates rather than opening a shell-level modal — the Friends rail's incoming-requests
 * section has no modal equivalent. Fixture id 6 (`user.friend_request.created`, actor Hana Kim,
 * who has a real pending incoming request in `handlers/friends.ts`) renders "Hana Kim wants to be
 * your friend"; clicking it routes to `/friends` AND pre-selects her, so the profile panel shows
 * the Accept/Decline action bar.
 */
test('Notification bell journey — a friend-request notification routes to /friends and pre-selects the requester', async ({
  page,
}) => {
  await seedAuthenticatedSession(page);

  await page.getByRole('button', { name: 'Notifications' }).click();
  await page.getByText('Hana Kim wants to be your friend').click();

  await expect(page).toHaveURL(/^http:\/\/localhost:5174\/friends$/);
  await expect(page.getByRole('dialog')).not.toBeVisible();
  // Pre-selected: the profile panel resolved Hana Kim's pending incoming request, so its
  // Accept/Decline action bar (PENDING_RECEIVED only) is showing.
  await expect(page.getByRole('button', { name: 'Accept', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Decline' })).toBeVisible();
  await expect(page.getByText('Select a friend to view their profile and chat.')).not.toBeVisible();

  // FRIEND-2 bug guard: accepting the request (Hana becomes a friend) and then
  // unfriending her — while the router still carries her focus id — must NOT
  // re-raise the "Friend request unavailable" dialog. That dialog is only for a
  // requester who was already gone on arrival; here the focus intent was
  // fulfilled the moment she first resolved.
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Friend', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Friend', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Unfriend' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Unfriend', exact: true }).click();

  await expect(page.getByRole('dialog', { name: 'Friend request unavailable' })).not.toBeVisible();
  await expect(page.getByText('Select a friend to view their profile and chat.')).toBeVisible();
});

/*
 * CLIENT-NOTIF-5: the requester is in none of the friend/request lists (cancelled the request, or
 * the account was deactivated). Seeded as a single unread notification pointing at `ghost-requester`
 * (unknown to `handlers/friends.ts`). Clicking it still routes to `/friends`, but instead of a
 * pre-selection it opens the "Friend request unavailable" dialog.
 */
test('Notification bell journey — a friend-request notification for a vanished requester shows the unavailable dialog', async ({
  page,
  mockSessionId,
}) => {
  await seedUnavailableFriendRequestNotification(mockSessionId);
  await seedAuthenticatedSession(page);

  await page.getByRole('button', { name: 'Notifications' }).click();
  await page.getByText('Sam Rivera wants to be your friend').click();

  await expect(page).toHaveURL(/^http:\/\/localhost:5174\/friends$/);
  await expect(page.getByRole('dialog', { name: 'Friend request unavailable' })).toBeVisible();
  await expect(page.getByText(/no longer available/)).toBeVisible();

  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('dialog', { name: 'Friend request unavailable' })).not.toBeVisible();
  // Nobody got pre-selected — the placeholder stays.
  await expect(page.getByText('Select a friend to view their profile and chat.')).toBeVisible();
});

/*
 * FRIEND-2: an outdated `user.friend_request.accepted` notification — the person
 * accepted then unfriended since, so `entityId` now matches nobody. Unlike the
 * `created` case above, this must NOT open the "unavailable" dialog (there is no
 * pending *request* for that copy to describe); it just lands on `/friends`.
 */
test('Notification bell journey — a stale "is now your friend" notification lands on /friends with no dialog', async ({
  page,
  mockSessionId,
}) => {
  await seedStaleAcceptedFriendNotification(mockSessionId);
  await seedAuthenticatedSession(page);

  await page.getByRole('button', { name: 'Notifications' }).click();
  await page.getByText('Sam Rivera is now your friend').click();

  await expect(page).toHaveURL(/^http:\/\/localhost:5174\/friends$/);
  await expect(page.getByText('Select a friend to view their profile and chat.')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Friend request unavailable' })).not.toBeVisible();
});

/*
 * CLIENT-NOTIF-7 (NTF-8): "Clear read" in the bell. Default fixtures: ids 1 and 2 unread, ids 3 to 7
 * read. The read rows go (the server hard-deletes them), the two unread rows and the badge stay, the
 * button leaves with nothing read, and the list is refetched afterwards.
 */
test('Notification bell journey — "Clear read" removes the read notifications and keeps the unread ones', async ({
  page,
}) => {
  await seedAuthenticatedSession(page);
  await page.getByRole('button', { name: 'Notifications' }).click();
  await expect(page.getByText('Your request to join "Sunday pickup run" was approved')).toBeVisible();
  await expect(page.getByText('Hana Kim wants to be your friend')).toBeVisible();

  const refetched = page.waitForResponse(
    (response) => response.url().includes('/api/notifications?') && response.request().method() === 'GET',
  );
  await page.getByRole('button', { name: 'Clear read' }).click();
  await refetched;

  await expect(page.getByText('Your request to join "Sunday pickup run" was approved')).not.toBeVisible();
  await expect(page.getByText('Hana Kim wants to be your friend')).not.toBeVisible();
  await expect(page.getByText('Priya Shah is now your friend')).not.toBeVisible();
  await expect(page.getByText('Priya Shah and 1 other commented on "Sunday pickup run"')).toBeVisible();
  await expect(page.getByText('Priya Shah requested to join "Sunday pickup run"')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear read' })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark all read' })).toBeVisible();
  await expect(page.getByLabel('2 unread notifications')).toHaveText('2');
});

/*
 * CLIENT-NOTIF-7 (NTF-8): the host's reason shows under a declined join request; a decline with no
 * reason shows no extra line.
 */
test('Notification bell journey — a declined join request shows the reason the host gave', async ({
  page,
  mockSessionId,
}) => {
  await seedRejectedJoinRequestNotifications(mockSessionId);
  await seedAuthenticatedSession(page);

  await page.getByRole('button', { name: 'Notifications' }).click();

  await expect(page.getByText('Your request to join "Sunday pickup run" was declined')).toBeVisible();
  await expect(page.getByText('Reason: The session is full, try the next one')).toBeVisible();
  await expect(page.getByText('Your request to join "Tuesday night hoops" was declined')).toBeVisible();
  await expect(page.getByText(/Reason:/)).toHaveCount(1);
});

/*
 * CLIENT-NOTIF-9: a post notification (`entityType: 'POST'`) opens the post. Post 1980 is only reachable through "Load more" of the
 * paginated feed fixture, so landing on its comment dialog also proves the deep-link route does not depend on the feed.
 */
test('Notification bell journey — a post notification routes to /posts/<id> and opens the post', async ({ page, mockSessionId }) => {
  await seedPaginatedFeedOnNextLoad(mockSessionId);
  await seedPostLikeNotification(mockSessionId);
  await seedAuthenticatedSession(page);

  await page.getByRole('button', { name: 'Notifications' }).click();
  await page.getByText('Alice Nguyen liked your post').click();

  await expect(page).toHaveURL(/\/posts\/1980$/);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Pickup game this weekend')).toBeVisible();
});

/*
 * CLIENT-GROUP-FUND-3: a group fund notification reads '<group> - <sentence>' (no person, no amount: one row merges tasks) and opens that group on
 * its Fund tab. `mockGroup` is Badminton, so the click also has to bring the Groups page's sport pill with it.
 */
test('Notification bell journey — a group fund notification opens the group on its Fund tab', async ({ page, mockSessionId }) => {
  await seedGroupFundNotifications(mockSessionId);
  await seedAuthenticatedSession(page);

  await page.getByRole('button', { name: 'Notifications' }).click();
  await expect(page.getByText('Friday Night Football - your task was verified')).toBeVisible();
  await page.getByText('Friday Night Football - a task waiting for you').click();

  await expect(page).toHaveURL(/\/groups$/);
  await expect(page.getByRole('tab', { name: 'Fund' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('250 000 ₫')).toBeVisible();
});

/*
 * CLIENT-GROUP-NOTIF-1 (group-impl B21, B36): the eight join request and invitation types read as sentences naming the group (and the person when
 * the row has one), the two refusals show their reason, and a click goes where its owner works: the Members tab for what is waiting or was
 * declined, the group's first tab for an accepted request, the "All" view for an invitation addressed to the user.
 */
test('Notification bell journey — join request and invitation notifications read and open the right place', async ({ page, mockSessionId }) => {
  await seedGroupMembershipNotifications(mockSessionId);
  await seedAuthenticatedSession(page);

  await page.getByRole('button', { name: 'Notifications' }).click();
  await expect(page.getByText('Alex Chen asked to join Friday Night Football')).toBeVisible();
  await expect(page.getByText('Your request to join Friday Night Football was approved')).toBeVisible();
  await expect(page.getByText('Your request to join Friday Night Football was declined')).toBeVisible();
  await expect(page.getByText('Reason: The group is full right now')).toBeVisible();
  await expect(page.getByText('Alex Chen invited you to join Friday Night Football')).toBeVisible();
  await expect(page.getByText('Alex Chen invited someone to Friday Night Football - waiting for your approval')).toBeVisible();
  await expect(page.getByText('Alex Chen accepted your invitation to Friday Night Football')).toBeVisible();
  await expect(page.getByText('Alex Chen declined your invitation to Friday Night Football')).toBeVisible();
  await expect(page.getByText('Reason: Schedule does not work for me')).toBeVisible();
  await expect(page.getByText('Your invitation to Friday Night Football was declined by an owner or admin')).toBeVisible();

  // what an owner works on opens the group's Members tab
  await page.getByText('Alex Chen asked to join Friday Night Football').click();
  await expect(page).toHaveURL(/\/groups$/);
  await expect(page.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');

  // an accepted request opens the group's first tab
  await page.getByRole('button', { name: 'Notifications' }).click();
  await page.getByText('Your request to join Friday Night Football was approved').click();
  await expect(page.getByRole('tab', { name: 'Posts' })).toHaveAttribute('aria-selected', 'true');

  // an invitation addressed to the user opens the "All" view, no group selected
  await page.getByRole('button', { name: 'Notifications' }).click();
  await page.getByText('Alex Chen invited you to join Friday Night Football').click();
  await expect(page.getByPlaceholder('Group name or invite code')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Members' })).toHaveCount(0);
});
