import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import { useGroupsPageStore } from '@/app/groupsPageStore';
import type { Group, SuggestedGroup } from '@/features/feed/types';
import { useSportCatalogStore } from '@/shared/lib/sportCatalogStore';
import { GroupsPage } from './GroupsPage';

const testUser = {
  id: 'user-1',
  email: 'jordan@example.com',
  firstName: 'Jordan',
  lastName: 'Lee',
  username: 'jordanlee',
  phoneNumber: null,
  avatarUrl: null,
  roles: ['ROLE_USER'],
};

const DISCOVERY_SEARCH_LABEL = 'Group name or invite code';

const group: Group = {
  id: 42,
  sportId: 5,
  groupName: 'Riverside Ballers',
  description: null,
  avatarUrl: null,
  coverUrl: null,
  isPrivate: false,
  isActive: true,
  createdBy: 'user-1',
  createdByFullName: 'Jordan Lee',
  memberCount: 12,
  currentUserRole: 'group_member',
  createdAt: '2026-07-15T00:00:00Z',
  updatedAt: '2026-07-15T00:00:00Z',
  pinnedPosts: null,
  countryId: 1,
  regionId: 101,
  timezone: null,
};

const footballProfile = {
  id: 101,
  userId: 'user-1',
  sportId: 5,
  sportName: 'Football',
  skillLevel: 'beginner',
  yearsOfExperience: 2,
  bio: null,
  attributes: {},
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

/** Data router — `GroupsPage`'s unsaved-changes guard uses `useBlocker`. */
function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/', element: <>{children}</> }], {
    initialEntries: ['/'],
  });
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

function page<T>(content: T[]) {
  return apiResponse({
    content,
    totalPages: 1,
    totalElements: content.length,
    number: 0,
    size: 20,
    first: true,
    last: true,
    numberOfElements: content.length,
    empty: content.length === 0,
  });
}

/** Everything but `/groups/user/*` answers with an empty page (or the sport fixtures); the
 * groups request is the one each test controls. */
function mockGet(groupsResponse: () => Promise<unknown>, extra?: (url: string) => unknown) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    const extraAnswer = extra?.(url);
    if (extraAnswer !== undefined) return extraAnswer as never;
    if (url === '/groups/user/user-1') return groupsResponse() as never;
    if (url === '/sports/profiles') return apiResponse([footballProfile]) as never;
    if (url === '/sports') {
      return apiResponse([{ id: 5, name: 'Football', iconUrl: null }]) as never;
    }
    if (url.endsWith('attribute-schema')) return apiResponse(null) as never;
    if (url.endsWith('/regions')) return apiResponse([]) as never;
    if (url === '/reference/languages' || url === '/reference/countries') {
      return apiResponse([]) as never;
    }
    return page([]) as never;
  });
}

describe('GroupsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setSession(testUser, 'access-token');
    useGroupsPageStore.setState({ activeSport: 'all', selectedGroupId: null, selectedGroupSportId: null });
  });

  afterEach(() => {
    cleanup();
    useAuthStore.getState().clearSession();
    useGroupsPageStore.setState({ activeSport: 'all', selectedGroupId: null, selectedGroupSportId: null });
  });

  describe('GRP-11: pending group selection', () => {
    it('shows the cover placeholder, not the discovery panel, while the groups query is loading', async () => {
      useGroupsPageStore.getState().selectGroup(42, 5);
      mockGet(() => new Promise(() => {}));
      render(<GroupsPage />, { wrapper });

      expect(await screen.findByTestId('group-cover-banner-placeholder')).toBeInTheDocument();
      expect(screen.getByText('Loading group…')).toBeInTheDocument();
      expect(screen.queryByLabelText(DISCOVERY_SEARCH_LABEL)).not.toBeInTheDocument();
    });

    it('keeps the same placeholder when the groups query errors', async () => {
      useGroupsPageStore.getState().selectGroup(42, 5);
      mockGet(() => Promise.reject(new Error('boom')));
      render(<GroupsPage />, { wrapper });

      await waitFor(() =>
        expect(screen.getByTestId('group-cover-banner-placeholder')).toBeInTheDocument(),
      );
      expect(screen.queryByLabelText(DISCOVERY_SEARCH_LABEL)).not.toBeInTheDocument();
    });

    it('swaps to the real banner once the groups query resolves with the selected group', async () => {
      useGroupsPageStore.getState().selectGroup(42, 5);
      mockGet(async () => page([group]));
      render(<GroupsPage />, { wrapper });

      expect(await screen.findByText('12 members')).toBeInTheDocument();
      expect(screen.queryByTestId('group-cover-banner-placeholder')).not.toBeInTheDocument();
      expect(screen.queryByLabelText(DISCOVERY_SEARCH_LABEL)).not.toBeInTheDocument();
    });

    it('lets the user leave the pending selection via "All groups"', async () => {
      useGroupsPageStore.getState().selectGroup(42, 5);
      mockGet(() => new Promise(() => {}));
      render(<GroupsPage />, { wrapper });

      (await screen.findByRole('button', { name: 'All groups' })).click();

      expect(await screen.findByLabelText(DISCOVERY_SEARCH_LABEL)).toBeInTheDocument();
      expect(screen.queryByTestId('group-cover-banner-placeholder')).not.toBeInTheDocument();
    });

    it('shows the discovery panel and no placeholder when nothing is selected, even while loading', async () => {
      mockGet(() => new Promise(() => {}));
      render(<GroupsPage />, { wrapper });

      expect(await screen.findByLabelText(DISCOVERY_SEARCH_LABEL)).toBeInTheDocument();
      expect(screen.queryByTestId('group-cover-banner-placeholder')).not.toBeInTheDocument();
    });

    it('falls back to the discovery panel for a stale id once the query has resolved without it', async () => {
      useGroupsPageStore.getState().selectGroup(999, 5);
      mockGet(async () => page([group]));
      render(<GroupsPage />, { wrapper });

      expect(await screen.findByLabelText(DISCOVERY_SEARCH_LABEL)).toBeInTheDocument();
      expect(screen.queryByTestId('group-cover-banner-placeholder')).not.toBeInTheDocument();
    });
  });

  describe('CLIENT-GROUP-FUND-1: the Fund tab', () => {
    const FUND_URL = '/groups/42/fund';

    function fundAnswer(overrides: Record<string, unknown>) {
      return apiResponse({
        setUp: true,
        enabled: true,
        treasurerId: 'user-tina',
        treasurerName: 'Tina Tran',
        currency: 'VND',
        openingBalance: 0,
        balance: 1250000,
        ownerOrAdmin: false,
        treasurer: false,
        ...overrides,
      });
    }

    /** Off the Posts tab the right rail asks for the group's leaderboard; an empty board keeps its card out of the way. */
    const EMPTY_BOARD = { entries: [], total: 0, nextCursor: null, me: null, rankedAt: null };
    const extraFor = (fundOverrides: Record<string, unknown>) => (url: string) => {
      if (url === FUND_URL) return fundAnswer(fundOverrides);
      if (url.includes('/leaderboard')) return apiResponse(EMPTY_BOARD);
      return undefined;
    };

    function openGroup(role: Group['currentUserRole'], fundOverrides: Record<string, unknown>) {
      useGroupsPageStore.getState().selectGroup(42, 5);
      mockGet(
        async () => page([{ ...group, currentUserRole: role }]),
        extraFor(fundOverrides),
      );
      render(<GroupsPage />, { wrapper });
    }

    it('shows every member the Fund tab while the fund is on, and the tab shows the balance and the Treasurer', async () => {
      const user = userEvent.setup();
      openGroup('group_member', { enabled: true });

      await user.click(await screen.findByRole('tab', { name: 'Fund' }));

      expect(await screen.findByText('1 250 000 ₫')).toBeInTheDocument();
      expect(screen.getByText('Tina Tran')).toBeInTheDocument();
    });

    it('never shows a plain member a disabled fund', async () => {
      openGroup('group_member', { enabled: false, treasurerId: null, treasurerName: null, balance: null });

      expect(await screen.findByText('12 members')).toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole('tab', { name: 'Posts' })).toBeInTheDocument());
      expect(screen.queryByRole('tab', { name: 'Fund' })).not.toBeInTheDocument();
    });

    it('shows an admin the disabled fund with its note, and "Open fund settings" opens the Settings tab on the fund section', async () => {
      const user = userEvent.setup();
      openGroup('group_admin', { enabled: false, ownerOrAdmin: true });

      await user.click(await screen.findByRole('tab', { name: 'Fund' }));
      expect(await screen.findByText(/currently off/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Open fund settings' }));

      expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
      expect(await screen.findByRole('switch', { name: 'Group fund' })).toBeInTheDocument();
      expect(useGroupsPageStore.getState().fundFocus).toBe(false);
    });

    it('leaves a remembered Fund tab for Posts when the member may not see the fund any more', async () => {
      useGroupsPageStore.getState().selectGroup(42, 5);
      useGroupsPageStore.setState({ activeGroupTab: 'fund' });
      mockGet(
        async () => page([{ ...group, currentUserRole: 'group_member' }]),
        (url) => (url === FUND_URL ? fundAnswer({ enabled: false }) : undefined),
      );
      render(<GroupsPage />, { wrapper });

      await waitFor(() => expect(useGroupsPageStore.getState().activeGroupTab).toBe('posts'));
    });

    it('hides the tab until the state is known', async () => {
      useGroupsPageStore.getState().selectGroup(42, 5);
      mockGet(
        async () => page([{ ...group, currentUserRole: 'group_owner' }]),
        (url) => (url === FUND_URL ? new Promise(() => {}) : undefined),
      );
      render(<GroupsPage />, { wrapper });

      expect(await screen.findByText('12 members')).toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: 'Fund' })).not.toBeInTheDocument();
    });
  });

  describe('CLIENT-GROUP-DISCOVERY-1: groups you may want to join', () => {
    const football = { id: 5, key: 'football' as const, name: 'Football', iconUrl: null };
    const tennis = { id: 2, key: 'tennis' as const, name: 'Tennis', iconUrl: null };
    const suggested: SuggestedGroup = {
      id: 77,
      sportId: 5,
      groupName: 'Harbour Kickers',
      avatarUrl: null,
      memberCount: 9,
      countryId: 1,
      regionId: 101,
      broadcastContent: null,
    };

    beforeEach(() => {
      // A real first visit has no stored sport: the page then resolves the first held one (the file's default stores 'all').
      useGroupsPageStore.setState({ activeSport: null });
      useSportCatalogStore.setState({
        sports: [football, tennis],
        byKey: new Map<string, typeof football | typeof tennis>([
          ['football', football],
          ['tennis', tennis],
        ]),
        byId: new Map<number, typeof football | typeof tennis>([
          [5, football],
          [2, tennis],
        ]),
      } as never);
    });

    /** `mockGet` plus the suggestions endpoint. */
    function mockGetWithSuggestions(content: SuggestedGroup[]) {
      const base = mockGet(async () => page([]));
      const fallback = base.getMockImplementation()!;
      base.mockImplementation(async (url: string, config?: unknown) =>
        url === '/groups/suggested' ? (page(content) as never) : fallback(url, config as never),
      );
      return base;
    }

    it("lists the suggested groups in the All groups state, narrowed to the active sport's id", async () => {
      const get = mockGetWithSuggestions([suggested]);
      render(<GroupsPage />, { wrapper });

      expect(await screen.findByRole('button', { name: 'Ask to join Harbour Kickers' })).toBeInTheDocument();
      expect(get.mock.calls.filter((call) => call[0] === '/groups/suggested')).toHaveLength(1);
      expect(get).toHaveBeenCalledWith('/groups/suggested', { params: { sportIds: [5], page: 0, size: 10 } });
    });

    it('Ask to join sends the same join request as the Join Group modal: the group name', async () => {
      mockGetWithSuggestions([suggested]);
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue(apiResponse({ id: 1 }) as never);
      const user = userEvent.setup();
      render(<GroupsPage />, { wrapper });

      await user.click(await screen.findByRole('button', { name: 'Ask to join Harbour Kickers' }));

      await waitFor(() => expect(post).toHaveBeenCalledWith('/groups/join-requests', { groupName: 'Harbour Kickers' }));
    });

    it("narrows the suggestions to the user's own region, else their country, never both", async () => {
      const get = mockGetWithSuggestions([suggested]);
      const base = get.getMockImplementation()!;
      get.mockImplementation(async (url: string, config?: unknown) =>
        url === '/users/me' ? (apiResponse({ id: 'user-1', countryId: 1, regionId: 101 }) as never) : base(url, config as never),
      );
      render(<GroupsPage />, { wrapper });

      await screen.findByRole('button', { name: 'Ask to join Harbour Kickers' });
      const calls = get.mock.calls.filter((call) => call[0] === '/groups/suggested');
      expect(calls).toHaveLength(1);
      expect(calls[0]![1]).toEqual({ params: { sportIds: [5], regionId: 101, page: 0, size: 10 } });
    });

    it('sends the country when the user has no region', async () => {
      const get = mockGetWithSuggestions([suggested]);
      const base = get.getMockImplementation()!;
      get.mockImplementation(async (url: string, config?: unknown) =>
        url === '/users/me' ? (apiResponse({ id: 'user-1', countryId: 1, regionId: null }) as never) : base(url, config as never),
      );
      render(<GroupsPage />, { wrapper });

      await screen.findByRole('button', { name: 'Ask to join Harbour Kickers' });
      const calls = get.mock.calls.filter((call) => call[0] === '/groups/suggested');
      expect(calls[0]![1]).toEqual({ params: { sportIds: [5], countryId: 1, page: 0, size: 10 } });
    });

    describe('Ask to join needs an active profile for the group’s sport', () => {
      const tennisGroup: SuggestedGroup = { ...suggested, id: 78, sportId: 2, groupName: 'Baseline Aces' };

      /** `mockGetWithSuggestions` plus the user's profiles with the inactive ones: Tennis is `inactiveTennis ? deactivated : absent`. */
      function mockProfiles(inactiveTennis: boolean) {
        const get = mockGetWithSuggestions([tennisGroup]);
        const base = get.getMockImplementation()!;
        get.mockImplementation(async (url: string, config?: unknown) => {
          const includeInactive = (config as { params?: { includeInactive?: boolean } } | undefined)?.params?.includeInactive === true;
          if (url === '/sports/profiles' && includeInactive && inactiveTennis) {
            return apiResponse([footballProfile, { ...footballProfile, id: 102, sportId: 2, sportName: 'Tennis', isActive: false }]) as never;
          }
          return base(url, config as never);
        });
        return get;
      }

      it('a sport the user has no profile for opens the add-sport intro first, and sends nothing', async () => {
        mockProfiles(false);
        const post = vi.spyOn(apiClient, 'post').mockResolvedValue(apiResponse({ id: 1 }) as never);
        const user = userEvent.setup();
        render(<GroupsPage />, { wrapper });

        await user.click(await screen.findByRole('button', { name: 'Ask to join Baseline Aces' }));

        expect(await screen.findByText('Add this sport to your profile?')).toBeInTheDocument();
        expect(screen.getByText(/asking to join will first add this sport to your profile/)).toBeInTheDocument();
        expect(post).not.toHaveBeenCalled();

        // OK moves on to the add-sport form, still without a request
        await user.click(screen.getByRole('button', { name: 'OK' }));
        expect(post).not.toHaveBeenCalled();
      });

      it('a deactivated profile opens the reactivate nudge; Yes reactivates it, then the join request goes out', async () => {
        mockProfiles(true);
        const post = vi.spyOn(apiClient, 'post').mockResolvedValue(apiResponse({ id: 1 }) as never);
        const user = userEvent.setup();
        render(<GroupsPage />, { wrapper });

        await user.click(await screen.findByRole('button', { name: 'Ask to join Baseline Aces' }));

        expect(await screen.findByText(/your Tennis profile is down/)).toBeInTheDocument();
        expect(post).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', { name: 'Yes' }));

        await waitFor(() => expect(post).toHaveBeenCalledWith('/sports/profiles', expect.objectContaining({ sportId: 2, isResume: true })));
        await waitFor(() => expect(post).toHaveBeenCalledWith('/groups/join-requests', { groupName: 'Baseline Aces' }));
      });

      it('closing the reactivate nudge cancels the request', async () => {
        mockProfiles(true);
        const post = vi.spyOn(apiClient, 'post').mockResolvedValue(apiResponse({ id: 1 }) as never);
        const user = userEvent.setup();
        render(<GroupsPage />, { wrapper });

        await user.click(await screen.findByRole('button', { name: 'Ask to join Baseline Aces' }));
        await user.click(await screen.findByRole('button', { name: 'Later' }));

        await waitFor(() => expect(screen.queryByText(/your Tennis profile is down/)).not.toBeInTheDocument());
        expect(post).not.toHaveBeenCalled();
      });

      it('a sport the user holds an active profile for is asked at once, no dialog', async () => {
        mockGetWithSuggestions([suggested]);
        const post = vi.spyOn(apiClient, 'post').mockResolvedValue(apiResponse({ id: 1 }) as never);
        const user = userEvent.setup();
        render(<GroupsPage />, { wrapper });

        await user.click(await screen.findByRole('button', { name: 'Ask to join Harbour Kickers' }));

        await waitFor(() => expect(post).toHaveBeenCalledWith('/groups/join-requests', { groupName: 'Harbour Kickers' }));
        expect(screen.queryByText('Add this sport to your profile?')).not.toBeInTheDocument();
      });
    });

    it('does not load suggestions while a group is selected', async () => {
      useGroupsPageStore.getState().selectGroup(42, 5);
      const get = mockGetWithSuggestions([suggested]);
      render(<GroupsPage />, { wrapper });

      expect(await screen.findByText('Loading group…')).toBeInTheDocument();
      expect(get).not.toHaveBeenCalledWith('/groups/suggested', expect.anything());
    });
  });
});
