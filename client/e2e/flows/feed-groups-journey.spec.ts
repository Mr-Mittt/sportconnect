import {
  seedAuthenticatedSession,
  seedPaginatedFeedOnNextLoad,
  seedSoftDeletedSportProfileOnNextLoad,
  seedZeroSportProfilesOnNextLoad,
  simulateCreatePostFailOnce, pickSportPill, fillCreateGroupGeo } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * FEED-10: the 8(+1 SPORT-1 delta)-step feed/groups journey (AUTH/FEED epic
 * § FEED-10), mirroring HF-11's home-feed-journey.spec.ts structure (one
 * `test()`, sequential `test.step()`s) but spanning both Home Feed and the
 * Groups page.
 *
 * Fixture setup, distinct from HF-11's 3-post default:
 * - `seedPaginatedFeedOnNextLoad` (MSW-1: e2e/mocks/paginatedFeedFixture.ts,
 *   seeded via the mock server's admin API) replaces this session's posts
 *   with 21 posts before the app's first fetch — one more than
 *   usePersonalFeed's page size, so "Load more" fetches a real second page.
 *   Two posts are special-cased: index 19 (last on page 0) is a GROUP_POST
 *   for `mockGroup`, reused by step 5; index 20 (only reachable via "Load
 *   more") is Pickleball rather than Badminton, reused by step 9's sport-filter
 *   check. Since this replaces postsState wholesale, none of HF-11's usual
 *   fixtures (mockPost/mockGroupPost/mockBasketballPost) are present in this
 *   spec — every assertion below targets the paginated set.
 * - `mockOwnedGroup` (fixtures.ts) is a second pre-seeded group where the
 *   test user is `group_owner` (vs. `mockGroup`'s `group_member`) — the
 *   dedicated fixture for step 8's admin/non-admin broadcast-toggle check.
 * - Step 7 (CLIENT-SESSION-71): the right rail's last card is the Leaderboard
 *   (the group's board inside a group, from e2e/mocks/handlers/leaderboard.ts);
 *   the Trending hashtags and Group broadcasts cards HF-11 and FEED-6/7 asserted
 *   here are gone.
 * - Step 4's "MSW-simulated error response" (FEED-10's acceptance
 *   criterion) uses `simulateCreatePostFailOnce` (mid-test, not on next
 *   load — MSW-1: a plain admin-API call, same as every other override
 *   helper now) against the newly-wired CreatePostForm `isError` state
 *   (FEED-10 product fix, since FEED-8 never surfaced create-post failures
 *   anywhere).
 */

test('Feed/groups journey', async ({ page, mockSessionId }) => {
  await seedPaginatedFeedOnNextLoad(mockSessionId);
  await seedAuthenticatedSession(page);
  // Scoped to GroupSpaceSwitcher specifically — "Friday Night Football" also
  // appears in the rail leaderboard card's subtitle, an ambiguous unscoped match.
  const groupSwitcher = page.getByRole('group', { name: 'Group filter' });

  await test.step('1. load — 20 posts render (page 0), "Load more" fetches a real second page', async () => {
    await expect(page.getByRole('article')).toHaveCount(20);
    await expect(page.getByText('Pickup game this weekend')).not.toBeVisible();

    // useInfiniteScrollSentinel's IntersectionObserver (rootMargin: 200px,
    // Feed.tsx) fires the exact same fetch this button does, and can win the
    // race under slow/contended rendering (real, benign race — a real user
    // would just see it already loaded). Only force the manual click if the
    // button hasn't already been superseded by that auto-fetch, so this step
    // still proves the manual fallback works without being racy against it.
    const loadMoreButton = page.getByRole('button', { name: 'Load more' });
    if (await loadMoreButton.isVisible().catch(() => false)) {
      await loadMoreButton.click().catch(() => {});
    }
    // CLIENT-SESSION-42: the page opens on Badminton (no "All" pill): page 1 holds only the Pickleball post, filtered out for now.
    await expect(page.getByRole('article')).toHaveCount(20);
    await expect(page.getByText('Pickup game this weekend', { exact: false })).not.toBeVisible();
    await expect(page.getByRole('button', { name: /load more/i })).not.toBeVisible();
  });

  await test.step('2. like toggle — fills and increments, reverts on second click', async () => {
    const like = page.getByRole('button', { name: 'Like' }).first();
    await expect(like).toContainText('3'); // mockPost's base likeCount, inherited by every seeded post
    await like.click();

    const unlike = page.getByRole('button', { name: 'Unlike' }).first();
    await expect(unlike).toHaveAttribute('aria-pressed', 'true');
    await expect(unlike).toContainText('4');
    await unlike.click();

    const reverted = page.getByRole('button', { name: 'Like' }).first();
    await expect(reverted).toHaveAttribute('aria-pressed', 'false');
    await expect(reverted).toContainText('3');
  });

  await test.step('3. add a comment — appears, commentCount increments', async () => {
    const firstArticle = page.getByRole('article').first();
    await expect(firstArticle.getByRole('button', { name: 'View comments' })).toContainText('1');
    await firstArticle.getByRole('button', { name: 'View comments' }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Add a comment').fill('Great turnout today!');
    await dialog.getByRole('button', { name: 'Post comment' }).click();
    await expect(dialog.getByText('Great turnout today!')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();

    await expect(firstArticle.getByRole('button', { name: 'View comments' })).toContainText('2');
  });

  await test.step('4. create a post — a simulated failure surfaces an error, then a retry succeeds', async () => {
    await simulateCreatePostFailOnce(mockSessionId);

    const composer = page.getByLabel('Create a post');
    await composer.fill('First attempt — should fail');
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await expect(page.getByText("Couldn't create post. Try again.")).toBeVisible();
    // The composer clears on submit regardless of outcome (CreatePostForm's
    // existing behavior, not changed by FEED-10) — retyping is the retry.
    await expect(composer).toHaveText('');

    await composer.fill('Great match, see everyone next week!');
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await expect(page.getByText("Couldn't create post. Try again.")).not.toBeVisible();
    await expect(page.getByRole('article').first()).toContainText(
      'Great match, see everyone next week!',
    );
    // FEED-15: the Badminton feed is read from the server 20 posts at a time. The create prepends the new post at once (21 on screen for a
    // moment), then the refetch of page 0 settles it at the newest 20 (the new post and 19 Badminton posts) with "Load more" offering the 20th
    // Badminton post. The Pickleball post is never in this feed. The settled count is therefore 21 only after that last page is loaded, by
    // "Load more" or by the scroll sentinel, whichever gets there first: click the button when it is there and retry until 21 stays.
    await expect(async () => {
      const loadMore = page.getByRole('button', { name: 'Load more' });
      if (await loadMore.isVisible()) await loadMore.click({ timeout: 1000 });
      await expect(page.getByRole('article')).toHaveCount(21, { timeout: 1500 });
    }).toPass({ timeout: 15000 });
  });

  await test.step('5. switch to a group\'s feed via the group switcher — content changes to that group\'s posts', async () => {
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Groups' }).click();
    await expect(page).toHaveURL('/groups');

    await groupSwitcher.getByRole('button', { name: /Friday Night Football/ }).click();
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByRole('article')).toContainText("Who's in for Friday training?");
  });

  await test.step('6. create a group — appears in the switcher and is selectable immediately', async () => {
    // GRP-1: GroupSpaceSwitcher's own "Group options" dropdown was removed
    // (redundant with GroupDiscoveryPanel's Join/Create entry points) — back
    // to "All" first, since the panel only renders in that state.
    await groupSwitcher.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('button', { name: 'Create Group' }).click();

    // GRP-8 part 1: step 5 selected "Friday Night Football" via the group
    // switcher, which now also drives this page's own sport pill to match
    // (`groupsPageStore.selectGroup`'s derivation) — deselecting the group
    // just now (the "All" click above) intentionally leaves that sport pill
    // on Badminton (mockGroup's real sportId, SPORT-3), since it's a *group*
    // deselection, not a *sport* reset. CreateGroupModal therefore opens with its
    // Sport select pre-filled with Badminton (CLIENT-GROUP-GEO-1: the select is always
    // shown, the sport is no longer locked) — the group is created as Badminton, in
    // the country and region picked here (the default profile has none to pre-fill).
    const dialog = page.getByRole('dialog');
    await dialog.locator('#create-group-name').fill('Sunday Runners');
    await expect(dialog.locator('#create-group-sport')).toHaveValue('badminton');
    await expect(dialog.getByRole('button', { name: 'Create group' })).toBeDisabled();
    await fillCreateGroupGeo(dialog);
    await dialog.getByRole('button', { name: 'Create group' }).click();
    await expect(dialog).not.toBeVisible();

    await expect(
      groupSwitcher.getByRole('button', { name: /Sunday Runners/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    // A brand-new group has no posts yet.
    await expect(page.getByText('No posts yet for this sport.')).toBeVisible();
  });

  await test.step('7. the right rail ends with the Leaderboard card: the group board in a group (I am outside the ten), "See all" opens the Statistics tab on its Leaderboard pill; Trending hashtags and Group broadcasts are gone (CLIENT-SESSION-71)', async () => {
    await groupSwitcher.getByRole('button', { name: /Friday Night Football/ }).click();
    const rail = page.getByRole('region', { name: 'Leaderboard' });
    await expect(page.getByRole('region', { name: 'Trending hashtags' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Group broadcasts' })).toHaveCount(0);
    await expect(rail.getByTestId('rail-subtitle')).toHaveText('Friday Night Football · Group board');
    // the ten first rows, then a dashed divider and my own row (rank 22 on this group's board)
    await expect(rail.getByTestId('rail-row')).toHaveCount(11);
    await expect(rail.getByRole('separator')).toBeVisible();
    const mine = rail.locator('[data-me="true"]');
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText('(You)');
    await expect(mine.getByTestId('rank-badge')).toHaveText('22');

    await rail.getByRole('button', { name: 'See all' }).click();
    await expect(page.getByRole('tab', { name: 'Statistics' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Leaderboard' })).toHaveAttribute('aria-selected', 'true');
  });

  await test.step('8. "Broadcast" toggle — absent for a member (mockGroup), present for the owner (mockOwnedGroup)', async () => {
    await groupSwitcher.getByRole('button', { name: /Friday Night Football/ }).click();
    await expect(page.getByRole('button', { name: /Broadcast/ })).not.toBeVisible();

    // GRP-8 part 1: the group switcher list is sport-filtered by this page's
    // own pill, which now reliably follows whatever group was last touched
    // (still Badminton, from the click above and step 6's Badminton group
    // create) — "Weekend Tennis Ladder" (Pickleball) isn't reachable in that
    // filtered list until the sport pill is reset to "All".
    await pickSportPill(page, 'Pickleball');
    await groupSwitcher.getByRole('button', { name: /Weekend Tennis Ladder/ }).click();
    await expect(page.getByRole('button', { name: /Broadcast/ })).toBeVisible();
  });

  await test.step('9. SPORT-1 delta — switching to a real sport profile filters the feed', async () => {
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Home' }).click();
    await expect(page).toHaveURL('/');
    // GroupsPage and HomeFeedPage both render the shared SportSwitcher with
    // the identical accessible name (role="group", aria-label="Sport
    // filter") — under a slow/contended route transition, GroupsPage's own
    // pills can still be attached for a moment after the URL already reads
    // '/', so an unscoped click here can race and land on the wrong page's
    // button (a real, reproduced failure: the click silently no-ops against
    // GroupsPage while Home Feed's own pill stays on "All"). Home Feed's
    // sr-only h1 is a page-unique anchor — waiting for it first guarantees
    // the click below targets Home Feed's own Sport filter.
    await expect(page.getByRole('heading', { name: 'Home Feed' })).toBeVisible();

    await page.getByRole('button', { name: 'Pickleball', exact: true }).click();
    // The Pickleball post sits on page 1: the empty Pickleball view still offers Load more (or the scroll sentinel fires the same fetch).
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByText('Pickup game this weekend', { exact: false })).toBeVisible();

    await page.getByRole('button', { name: 'Badminton', exact: true }).click();
    // FEED-15: the sport goes to the server, so Badminton is its own feed: its first page is the newest 20 (the post created in step 4 and 19
    // seeded ones) and the last seeded post is on the next page, loaded by "Load more" or the scroll sentinel, whichever gets there first.
    await expect(async () => {
      const loadMore = page.getByRole('button', { name: 'Load more' });
      if (await loadMore.isVisible()) await loadMore.click({ timeout: 1000 });
      await expect(page.getByRole('article')).toHaveCount(21, { timeout: 1500 });
    }).toPass({ timeout: 15000 });
  });
});

/*
 * SPORT-1 delta, isolated: a user with zero sport profiles (impossible in
 * the main journey above, which needs the primary fixture user's real sport
 * profiles for step 9) must still render Home Feed without crashing — same
 * "separate small test()" precedent as a11y.spec.ts's multiple independent
 * tests in one file.
 */
test('zero sport profiles renders without error', async ({ page, mockSessionId }) => {
  await seedZeroSportProfilesOnNextLoad(mockSessionId);
  await seedAuthenticatedSession(page);

  await expect(page.getByRole('group', { name: 'Sport filter' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add sport' })).toBeVisible();
  // No "All" pill (CLIENT-SESSION-42) and no sport pills besides "Add sport" — zero profiles, not a crash.
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Sport filter' }).getByRole('button')).toHaveCount(1);
});

/*
 * CLIENT-MODAL-1: a failed add-sport must not still be on screen the next time the
 * dialog opens. The confirmed instance of the bug, through the real flow.
 *
 * The failure is forced with page.route() rather than by submitting a genuine duplicate:
 * the Sport select only offers sports the user does *not* already hold, so the handler's
 * real "Already has a profile for this sport" 400 is unreachable through this UI. Same
 * forced-failure pattern auth-journey.spec.ts already uses for its logout 401.
 *
 * Zero-profile fixture so "Add sport" is enabled at all — the primary fixture user holds
 * every catalog sport and renders it aria-disabled (home-feed-journey step 7).
 */
test('a failed add-sport does not reappear when the dialog is reopened', async ({
  page,
  mockSessionId,
}) => {
  await seedZeroSportProfilesOnNextLoad(mockSessionId);
  await seedAuthenticatedSession(page);

  await page.route('**/api/sports/profiles', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        message: 'Already has a profile for this sport',
        data: null,
        timestamp: '',
      }),
    });
  });

  await page.getByRole('button', { name: 'Add sport' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a sport' });
  await dialog.getByLabel('Skill level').selectOption('beginner');
  await dialog.getByRole('button', { name: 'Add sport' }).click();

  await expect(dialog.getByRole('alert')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Add sport' }).click();
  const reopened = page.getByRole('dialog', { name: 'Add a sport' });
  await expect(reopened).toBeVisible();
  // Before the fix the previous failure was already rendered here: the modal's `key`
  // remount cleared its fields but not the page-owned mutation's isError.
  await expect(reopened.getByRole('alert')).toBeHidden();
});

/*
 * CLIENT-MODAL-1: CreateGroupModal's reset is inline in GroupsPage's JSX rather than in a
 * hook, and no RTL test in this repo renders GroupsPage — so this is the regression test
 * for it. Same forced-failure pattern as the add-sport case above.
 */
test('a failed create-group does not reappear when the modal is reopened', async ({ page }) => {
  await seedAuthenticatedSession(page, '/groups');

  await page.route('**/api/groups', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        message: 'Could not create that group',
        data: null,
        timestamp: '',
      }),
    });
  });

  await page.getByRole('button', { name: 'Create Group' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a group' });
  await dialog.locator('#create-group-name').fill('Sunday Runners');
  // CLIENT-GROUP-GEO-1: the Sport select is pre-filled with the page's active sport, and the country and region are picked (the default profile has none).
  await expect(dialog.locator('#create-group-sport')).not.toHaveValue('');
  await fillCreateGroupGeo(dialog);
  await dialog.getByRole('button', { name: 'Create group' }).click();

  await expect(dialog.getByRole('alert')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Create Group' }).click();
  const reopened = page.getByRole('dialog', { name: 'Create a group' });
  await expect(reopened).toBeVisible();
  await expect(reopened.getByRole('alert')).toBeHidden();
});

/*
 * CLIENT-MODAL-1: the same for DeleteGroupConfirmDialog, the other GroupsPage dialog whose
 * reset is inline JSX. Reached through the owner-only Danger zone in the Settings tab.
 */
test('a failed delete-group does not reappear when the dialog is reopened', async ({ page }) => {
  await seedAuthenticatedSession(page, '/groups');

  await page.route('**/api/groups/*', async (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        message: 'Could not delete that group',
        data: null,
        timestamp: '',
      }),
    });
  });

  // Settings only exists once a group is selected — same entry group-settings.spec.ts uses.
  await pickSportPill(page, 'Pickleball');
  await page
    .getByRole('group', { name: 'Group filter' })
    .getByRole('button', { name: /Weekend Tennis Ladder/ })
    .click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Delete Group' }).click();

  const dialog = page.getByRole('dialog').filter({ hasText: 'Delete' });
  await dialog.getByRole('button', { name: 'Delete group' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Delete Group' }).click();
  const reopened = page.getByRole('dialog').filter({ hasText: 'Delete' });
  await expect(reopened).toBeVisible();
  await expect(reopened.getByRole('alert')).toBeHidden();
});

/*
 * SPORT-5: a sport activated mid-session is picked up on the next "Add sport" click.
 *
 * The catalogue query is staleTime: 0 and so refetches on mount and on window focus — but
 * nothing refetched at click time, so a session that stayed mounted and never lost focus
 * kept serving whatever it last saw. This drives the exact sequence that used to fail:
 * hold everything, see the dialog, have a sport activated, click again.
 *
 * The mid-test activation is a page.route() override of GET /api/sports rather than a
 * fixture mutation, because the MSW handler serves a module-level constant.
 */
test('a sport activated mid-session appears on the next "Add sport" click', async ({ page }) => {
  await seedAuthenticatedSession(page);

  // The fixture user holds every catalogue sport (Badminton, Pickleball), so this states
  // that rather than sitting there disabled.
  await page.getByRole('button', { name: 'Add sport' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Nothing left to add')).toBeVisible();
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(dialog).toBeHidden();

  // An admin activates Squash while the page stays mounted and focused.
  await page.route('**/api/sports', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        message: '',
        data: [
          { id: 1, name: 'Badminton', category: null, iconUrl: null, isActive: true },
          { id: 3, name: 'Pickleball', category: null, iconUrl: null, isActive: true },
          { id: 9, name: 'Squash', category: null, iconUrl: null, isActive: true },
        ],
        timestamp: '',
      }),
    });
  });

  await page.getByRole('button', { name: 'Add sport' }).click();

  // The picker now, not the dialog — and Squash is the sport it offers.
  const picker = page.getByRole('dialog', { name: 'Add a sport' });
  await expect(picker).toBeVisible();
  await expect(picker.getByLabel('Sport')).toHaveValue('squash');
});

/*
 * SPORT-10: re-adding a sport with a soft-deleted profile offers the read-only
 * "Reactivate" flow (pre-filled skill/YoE, `isResume: true`) instead of a lossy fresh create.
 */
test('re-adding a soft-deleted sport shows the read-only Reactivate flow', async ({
  page,
  mockSessionId,
}) => {
  // Fixture user keeps Badminton active; Pickleball becomes soft-deleted (prev advanced / 6y).
  await seedSoftDeletedSportProfileOnNextLoad(mockSessionId);
  await seedAuthenticatedSession(page);

  await page.getByRole('button', { name: 'Add sport' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a sport' });
  await expect(dialog.getByText(/You had a Pickleball profile before/)).toBeVisible();

  const skill = dialog.getByLabel('Skill level');
  await expect(skill).toHaveValue('advanced');
  await expect(skill).toBeDisabled();
  await expect(dialog.getByLabel('Years of experience (optional)')).toBeDisabled();

  await dialog.getByRole('button', { name: 'Reactivate' }).click();
  await expect(dialog).toBeHidden();

  // The muted "Reactivate Pickleball" pill (§2e) goes away and Pickleball is an active pill.
  const filter = page.getByRole('group', { name: 'Sport filter' });
  await expect(
    filter.getByRole('button', { name: 'Pickleball', description: 'Reactivate Pickleball' }),
  ).toBeHidden();
  await expect(filter.getByRole('button', { name: 'Pickleball' })).toBeVisible();
});

/*
 * SPORT-10 §2e: on a non-profile page the deactivated sport shows as a muted pill; clicking it
 * prompts the reactivate nudge. "Later" lets the selection through and silences the nudge for
 * the session.
 */
test('Home Feed — a deactivated sport pill prompts the reactivate nudge, "Later" lets it through', async ({
  page,
  mockSessionId,
}) => {
  await seedSoftDeletedSportProfileOnNextLoad(mockSessionId); // Pickleball soft-deleted
  await seedAuthenticatedSession(page);

  const filter = page.getByRole('group', { name: 'Sport filter' });
  const pickleball = filter.getByRole('button', { name: 'Pickleball' });
  await expect(pickleball).toBeVisible();
  await expect(pickleball).toHaveClass(/text-text-muted/);

  await pickleball.click();
  const nudge = page.getByRole('dialog');
  await expect(nudge.getByText('This sport profile is down. Do you want to bring it up?')).toBeVisible();

  await nudge.getByRole('button', { name: 'Later' }).click();
  await expect(nudge).toBeHidden();
  await expect(pickleball).toHaveAttribute('aria-pressed', 'true'); // selection went through

  // Switch away and back — no nudge this time (deferred for the session).
  await filter.getByRole('button', { name: 'Badminton', exact: true }).click();
  await pickleball.click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(pickleball).toHaveAttribute('aria-pressed', 'true');
});

/*
 * SPORT-10 §2e: on the Groups page, opening a group linked to a deactivated sport raises the
 * group-flavoured nudge; "Yes" reactivates the profile.
 */
test('Groups — opening a group linked to a deactivated sport prompts the reactivate nudge', async ({
  page,
  mockSessionId,
}) => {
  await seedSoftDeletedSportProfileOnNextLoad(mockSessionId); // Pickleball soft-deleted
  // CLIENT-SESSION-42: the Groups page's sport pill is Pickleball (a saved view). The muted Pickleball pill cannot be picked now, so the
  // page is restored on it, as a reload does, instead of choosing it.
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'groups-page-storage',
      JSON.stringify({
        state: { activeSport: 'pickleball', selectedGroupId: null, selectedGroupSportId: null, activeGroupTab: 'posts' },
        version: 1,
      }),
    );
  });
  await seedAuthenticatedSession(page, '/groups');

  // Real, reproducible race (not flakiness) — found while investigating this test's own e2e
  // failure, 2026-09-23: the group-nudge gate in GroupsPage.tsx's selectGroupAndShowPosts checks
  // `inactiveSports` from useResumableSports() (its own separate `GET /sports/profiles?
  // includeInactive=true` query), which is not what the Group-filter row's own rendering waits
  // on — so a click fired before that query resolves silently selects the group with no nudge at
  // all (confirmed via `page.getByRole('dialog')` never appearing, not just being slow). The
  // muted "Reactivate Pickleball" Sport-filter pill depends on that exact same query, so waiting
  // for it here is a real readiness signal, not an arbitrary delay — same pattern the "Home Feed —
  // a deactivated sport pill..." test above already uses before its own click.
  await expect(
    page
      .getByRole('group', { name: 'Sport filter' })
      .getByRole('button', { name: 'Pickleball', description: 'Reactivate Pickleball' }),
  ).toBeVisible();

  // "Weekend Tennis Ladder" is a Pickleball group (mockOwnedGroup, sportId 3).
  await page
    .getByRole('group', { name: 'Group filter' })
    .getByRole('button', { name: /Weekend Tennis Ladder/ })
    .click();

  const nudge = page.getByRole('dialog');
  await expect(
    nudge
      .getByText(
        'This is a Pickleball group, but your Pickleball profile is down. Do you want to bring it up?',
      )
      .first(),
  ).toBeVisible();

  await nudge.getByRole('button', { name: 'Yes' }).click();
  await expect(nudge).toBeHidden();

  // Pickleball reactivated — the muted "Reactivate Pickleball" Sport-filter pill is gone.
  await expect(
    page
      .getByRole('group', { name: 'Sport filter' })
      .getByRole('button', { name: 'Pickleball', description: 'Reactivate Pickleball' }),
  ).toBeHidden();
});
