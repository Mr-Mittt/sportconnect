import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import { useProfilePageStore } from '@/app/profilePageStore';
import type { Post } from '@/features/feed/types';
import type { UserResponse } from './types';
import { ProfilePage } from './ProfilePage';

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

const profileFixture: UserResponse = {
  id: 'user-1',
  email: 'jordan@example.com',
  firstName: 'Jordan',
  lastName: 'Lee',
  username: 'jordanlee',
  phoneNumber: null,
  dateOfBirth: null,
  gender: null,
  bio: 'Midfielder, weekend regular.',
  avatarUrl: null,
  coverUrl: null,
  location: null,
  city: 'Riverside',
  country: null,
  countryId: null,
  regionId: null,
  regionName: null,
  heightCm: null,
  weightKg: null,
  shoeSizeMm: null,
  isEmailVerified: true,
  isActive: true,
  roles: ['ROLE_USER'],
  createdAt: '2026-01-01T00:00:00Z',
  lastLoginAt: null,
  fullName: 'Jordan Lee',
};

/**
 * `useUnsavedChangesGuard`'s `useBlocker` (PROFILE-10) requires a data router, unlike the plain
 * `<MemoryRouter>` this wrapper used before — same two-route memory-router shape
 * `useSettingsUnsavedGuard.test.tsx` (`features/groups/`) already established for this exact need.
 */
function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      { path: '/', element: <>{children}</> },
      { path: '/elsewhere', element: <div>Elsewhere</div> },
    ],
    { initialEntries: ['/'] },
  );
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

function emptyPage() {
  return apiResponse({
    content: [],
    totalPages: 1,
    totalElements: 0,
    number: 0,
    size: 20,
    first: true,
    last: true,
    numberOfElements: 0,
    empty: true,
  });
}

function post(overrides: Partial<Post> & Pick<Post, 'id' | 'content' | 'sportId'>): Post {
  return {
    userId: 'user-1',
    userFullName: 'Jordan Lee',
    userAvatarUrl: null,
    postType: 'USER_FEED',
    groupId: null,
    latitude: null,
    longitude: null,
    locationName: null,
    visibility: 'public',
    media: [],
    hashtags: [],
    previewComments: [],
    likeCount: 0,
    commentCount: 0,
    shareCount: 0,
    isLikedByCurrentUser: false,
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
    broadcastEndTime: null,
    ...overrides,
  };
}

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

const basketballProfile = {
  ...footballProfile,
  id: 102,
  sportId: 6,
  sportName: 'Basketball',
  skillLevel: 'advanced',
};

/** Static (test-invariant) GET responses — same "right rail's page-independent hooks"
 * shape every other page-integration test (HomeFeedPage/FriendsPage) uses. */
function staticGetResponse(
  url: string,
  sportProfiles: typeof footballProfile[],
): { data: unknown } | undefined {
  if (url === '/users/me') return apiResponse(profileFixture);
  // CLIENT-REF-3: EditProfileModal (unconditionally mounted, only its Dialog is closed) now wires
  // useGeoLocaleFieldsData() itself, and ProfilePage fetches preferences for its languageCode
  // seed — both fire on mount regardless of the modal's own open state.
  if (url === '/users/me/preferences') {
    return apiResponse({
      language: null,
      timezone: null,
      distanceUnit: null,
      notificationEmail: null,
      notificationPush: null,
      notificationSms: null,
      privacyProfile: null,
      privacyLocation: null,
      createdAt: null,
      updatedAt: null,
    });
  }
  if (url === '/reference/languages') return apiResponse([]);
  if (url === '/reference/countries') return apiResponse([]);
  if (url === '/sports/profiles') return apiResponse(sportProfiles);
  if (url === '/sports') {
    return apiResponse([
      { id: 5, name: 'Football', iconUrl: null },
      { id: 6, name: 'Basketball', iconUrl: null },
      { id: 2, name: 'Tennis', iconUrl: null },
    ]);
  }
  if (url === '/hashtags/trending') return emptyPage();
  if (url === '/posts/broadcast') return emptyPage();
  if (url === '/groups/user/user-1') return emptyPage();
  if (url === '/sessions/upcoming') return emptyPage();
  if (url === '/sports/5/attribute-schema') return apiResponse(null);
  if (url === '/sports/6/attribute-schema') return apiResponse(null);
  return undefined;
}

function mockProfileGet(
  posts: Post[],
  { sportProfiles = [footballProfile, basketballProfile] }: { sportProfiles?: typeof footballProfile[] } = {},
) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    const staticResponse = staticGetResponse(url, sportProfiles);
    if (staticResponse) return staticResponse;
    if (url === '/posts/mine') return apiResponse({ content: posts, topId: null, bottomId: null, hasMore: false });
    throw new Error(`unexpected GET ${url}`);
  });
}

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setSession(testUser, 'access-token');
    useProfilePageStore.setState({ activeSport: null });
    // CLIENT-REF-3: the mount-time silent resolve EditProfileModal's useGeoLocaleFieldsData() call
    // fires — same all-null default RegisterPage.test.tsx uses.
    vi.spyOn(apiClient, 'post').mockResolvedValue(
      apiResponse({ language: null, country: null, region: null, source: null }),
    );
  });

  afterEach(() => {
    cleanup();
    useAuthStore.getState().clearSession();
  });

  it('renders Posts by default and switches to Memories/Settings content on tab click', async () => {
    const user = userEvent.setup();
    mockProfileGet([post({ id: '1', content: 'Football post', sportId: 5 })]);
    render(<ProfilePage />, { wrapper });

    await waitFor(() => expect(screen.getByText('Football post')).toBeInTheDocument());
    expect(screen.getByRole('region', { name: 'Upcoming sessions' })).toBeInTheDocument();
    // CLIENT-SESSION-71: the rail's last card is the leaderboard
    expect(screen.getByRole('region', { name: 'Leaderboard' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Trending hashtags' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Group broadcasts' })).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Memories' }));
    expect(screen.getByRole('heading', { name: 'Memories' })).toBeInTheDocument();
    expect(screen.queryByText('Football post')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Settings' }));
    await waitFor(() => expect(screen.getByLabelText('Skill level')).toHaveValue('beginner'));
  });

  describe('PROFILE-12: header placeholder', () => {
    function mockProfileFailingWith(usersMe: () => Promise<unknown>) {
      return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
        if (url === '/users/me') return usersMe() as never;
        const staticResponse = staticGetResponse(url, [footballProfile, basketballProfile]);
        if (staticResponse) return staticResponse;
        if (url === '/posts/mine') return apiResponse({ content: [], topId: null, bottomId: null, hasMore: false });
        throw new Error(`unexpected GET ${url}`);
      });
    }

    it('renders the placeholder (session name, no Edit button) while the profile query is loading', () => {
      mockProfileFailingWith(() => new Promise(() => {}));
      render(<ProfilePage />, { wrapper });

      const placeholder = screen.getByTestId('profile-header-placeholder');
      expect(placeholder).toHaveTextContent(`${testUser.firstName} ${testUser.lastName}`);
      expect(screen.queryByRole('button', { name: 'Edit profile' })).not.toBeInTheDocument();
    });

    it('renders the same placeholder when the profile query errors', async () => {
      mockProfileFailingWith(() => Promise.reject(new Error('boom')));
      render(<ProfilePage />, { wrapper });

      await waitFor(() => expect(screen.getByTestId('profile-header-placeholder')).toBeInTheDocument());
      expect(screen.queryByRole('button', { name: 'Edit profile' })).not.toBeInTheDocument();
    });

    it('swaps to the real header once the profile resolves', async () => {
      mockProfileGet([]);
      render(<ProfilePage />, { wrapper });

      expect(await screen.findByRole('button', { name: 'Edit profile' })).toBeInTheDocument();
      expect(screen.queryByTestId('profile-header-placeholder')).not.toBeInTheDocument();
    });
  });

  it('propagates a SportSwitcher change to both Posts and Settings', async () => {
    const user = userEvent.setup();
    mockProfileGet([
      post({ id: '1', content: 'Football post', sportId: 5 }),
      post({ id: '2', content: 'Basketball post', sportId: 6 }),
    ]);
    render(<ProfilePage />, { wrapper });

    // Defaults to the first sport profile (Football) — PROFILE-4's useProfileActiveSport.
    await waitFor(() => expect(screen.getByText('Football post')).toBeInTheDocument());
    expect(screen.queryByText('Basketball post')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Basketball/ }));

    await waitFor(() => expect(screen.getByText('Basketball post')).toBeInTheDocument());
    expect(screen.queryByText('Football post')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Settings' }));
    await waitFor(() => expect(screen.getByLabelText('Skill level')).toHaveValue('advanced'));
  });

  it('auto-opens the Add sport modal on page load when the caller has zero sport profiles', async () => {
    mockProfileGet([], { sportProfiles: [] });
    render(<ProfilePage />, { wrapper });

    const dialog = await screen.findByRole('dialog', { name: 'Add a sport' });
    expect(within(dialog).getByText(/add a sport first/i)).toBeInTheDocument();
  });

  it('PROFILE-12: does not auto-open Add sport while the sport profiles are still loading', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/sports/profiles') return new Promise(() => {}) as never;
      const staticResponse = staticGetResponse(url, [footballProfile]);
      if (staticResponse) return staticResponse;
      if (url === '/posts/mine') return apiResponse({ content: [], topId: null, bottomId: null, hasMore: false });
      throw new Error(`unexpected GET ${url}`);
    });
    render(<ProfilePage />, { wrapper });

    // Give the (empty-list) effect every chance to fire, then assert it did not.
    await screen.findByTestId('profile-header-placeholder');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('dialog', { name: 'Add a sport' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add sport' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('PROFILE-12: does not auto-open Add sport when the sport profiles fail to load', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/sports/profiles') throw new Error('boom');
      const staticResponse = staticGetResponse(url, [footballProfile]);
      if (staticResponse) return staticResponse;
      if (url === '/posts/mine') return apiResponse({ content: [], topId: null, bottomId: null, hasMore: false });
      throw new Error(`unexpected GET ${url}`);
    });
    render(<ProfilePage />, { wrapper });

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Add sport' })).toHaveAttribute('aria-disabled', 'true'),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('dialog', { name: 'Add a sport' })).not.toBeInTheDocument();
  });

  it('does not open the Add sport modal when the caller already has a sport profile', async () => {
    mockProfileGet([post({ id: '1', content: 'Football post', sportId: 5 })]);
    render(<ProfilePage />, { wrapper });

    await waitFor(() => expect(screen.getByText('Football post')).toBeInTheDocument());
    expect(screen.queryByRole('dialog', { name: 'Add a sport' })).not.toBeInTheDocument();
  });

  const softDeletedTennis = {
    ...footballProfile,
    id: 103,
    sportId: 2,
    sportName: 'Tennis',
    skillLevel: 'advanced',
    yearsOfExperience: 7,
    isActive: false,
  };

  /** GET mock where the `?includeInactive=true` list also carries a soft-deleted Tennis row. */
  function mockGetWithSoftDeletedTennis(deleteSpy?: ReturnType<typeof vi.spyOn>) {
    let tennisActive = false;
    if (deleteSpy) {
      deleteSpy.mockImplementation(async () => {
        tennisActive = false;
        return apiResponse(null);
      });
    }
    return vi.spyOn(apiClient, 'get').mockImplementation(
      async (url: string, config?: { params?: Record<string, unknown> }) => {
        if (url === '/sports/profiles') {
          const active = [footballProfile, basketballProfile];
          if (config?.params?.includeInactive === true) {
            return apiResponse([...active, { ...softDeletedTennis, isActive: tennisActive }]);
          }
          return apiResponse(tennisActive ? [...active, softDeletedTennis] : active);
        }
        if (url === '/sports/2/attribute-schema') return apiResponse(null);
        const staticResponse = staticGetResponse(url, [footballProfile, basketballProfile]);
        if (staticResponse) return staticResponse;
        if (url === '/posts/mine') return apiResponse({ content: [], topId: null, bottomId: null, hasMore: false });
        throw new Error(`unexpected GET ${url}`);
      },
    );
  }

  it('SPORT-10: a deactivated SportSwitcher pill opens the Settings tab for that sport, read-only', async () => {
    const user = userEvent.setup();
    mockGetWithSoftDeletedTennis();
    render(<ProfilePage />, { wrapper });

    const tennisPill = await screen.findByRole('button', { name: 'Tennis' });
    expect(tennisPill).toHaveClass('text-text-muted');

    await user.click(tennisPill);

    // Landed on the Settings tab, showing Tennis, toggle Inactive, fields read-only.
    expect(await screen.findByRole('switch', { name: /Tennis profile: Inactive/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Skill level')).toHaveValue('advanced');
    expect(screen.getByLabelText('Skill level')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(screen.queryByRole('dialog', { name: 'Add a sport' })).not.toBeInTheDocument();
  });

  it('SPORT-10: the Active toggle confirms then DELETEs the profile', async () => {
    const user = userEvent.setup();
    const deleteSpy = vi.spyOn(apiClient, 'delete');
    mockGetWithSoftDeletedTennis();
    deleteSpy.mockResolvedValue(apiResponse(null));
    render(<ProfilePage />, { wrapper });

    // Open Settings on the active Football sport.
    await user.click(await screen.findByRole('tab', { name: 'Settings' }));
    await user.click(await screen.findByRole('switch', { name: /Football profile: Active/ }));

    // Confirm dialog with the deactivate copy.
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/hidden from your active sports/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));

    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith('/sports/profiles/101'));
  });

  describe('Settings unsaved-changes guard (PROFILE-10)', () => {
    async function openSettingsAndEdit(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole('tab', { name: 'Settings' }));
      await waitFor(() => expect(screen.getByLabelText('Skill level')).toHaveValue('beginner'));
      // Dirty the draft via Years of experience (2 -> 25). SPORT-8 removed the
      // "Preferred position" field this helper previously typed into.
      await user.type(screen.getByLabelText('Years of experience'), '5');
    }

    it('blocks switching away from Settings via ProfileTabs while dirty, and Discard proceeds', async () => {
      const user = userEvent.setup();
      mockProfileGet([post({ id: '1', content: 'Football post', sportId: 5 })]);
      render(<ProfilePage />, { wrapper });
      await waitFor(() => expect(screen.getByText('Football post')).toBeInTheDocument());
      await openSettingsAndEdit(user);

      await user.click(screen.getByRole('tab', { name: 'Posts' }));

      const dialog = await screen.findByRole('dialog', { name: 'Unsaved changes' });
      expect(within(dialog).getByText(/unsaved changes to this sport profile/i)).toBeInTheDocument();
      // Blocked — still on Settings, still showing the edited value.
      expect(screen.getByLabelText('Years of experience')).toHaveValue(25);

      await user.click(within(dialog).getByRole('button', { name: 'Discard changes' }));

      await waitFor(() => expect(screen.getByText('Football post')).toBeInTheDocument());
      expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument();
    });

    it('blocks switching the SportSwitcher pill while Settings is dirty, and Save proceeds once it succeeds', async () => {
      const user = userEvent.setup();
      mockProfileGet([post({ id: '1', content: 'Football post', sportId: 5 })]);
      const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValueOnce({
        data: {
          success: true,
          message: '',
          data: { ...footballProfile, yearsOfExperience: 25 },
          timestamp: '',
        },
      });
      render(<ProfilePage />, { wrapper });
      await waitFor(() => expect(screen.getByText('Football post')).toBeInTheDocument());
      await openSettingsAndEdit(user);

      await user.click(screen.getByRole('button', { name: /Basketball/ }));

      const dialog = await screen.findByRole('dialog', { name: 'Unsaved changes' });
      // Blocked — still Football's data, the pill switch hasn't gone through yet.
      expect(screen.getByLabelText('Years of experience')).toHaveValue(25);

      await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

      await waitFor(() =>
        expect(putSpy).toHaveBeenCalledWith(
          '/sports/profiles/101',
          expect.objectContaining({ yearsOfExperience: 25 }),
        ),
      );
      // The guarded pill switch now proceeds automatically once the save resolves.
      await waitFor(() => expect(screen.getByLabelText('Skill level')).toHaveValue('advanced'));
      expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument();
    });

    it('cancelling the dialog leaves the draft intact and stays on Settings', async () => {
      const user = userEvent.setup();
      mockProfileGet([post({ id: '1', content: 'Football post', sportId: 5 })]);
      render(<ProfilePage />, { wrapper });
      await waitFor(() => expect(screen.getByText('Football post')).toBeInTheDocument());
      await openSettingsAndEdit(user);

      await user.click(screen.getByRole('tab', { name: 'Posts' }));
      const dialog = await screen.findByRole('dialog', { name: 'Unsaved changes' });
      await user.click(within(dialog).getByRole('button', { name: /close|cancel/i }));

      expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('Years of experience')).toHaveValue(25);
    });

    it('does not block switching tabs/pills when Settings has no unsaved changes', async () => {
      const user = userEvent.setup();
      mockProfileGet([post({ id: '1', content: 'Football post', sportId: 5 })]);
      render(<ProfilePage />, { wrapper });
      await waitFor(() => expect(screen.getByText('Football post')).toBeInTheDocument());

      await user.click(screen.getByRole('tab', { name: 'Settings' }));
      await waitFor(() => expect(screen.getByLabelText('Skill level')).toHaveValue('beginner'));
      await user.click(screen.getByRole('tab', { name: 'Posts' }));

      expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByText('Football post')).toBeInTheDocument());
    });
  });
});
