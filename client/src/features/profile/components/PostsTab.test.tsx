import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import { useProfilePageStore } from '@/app/profilePageStore';
import type { CursorPage, PageResponse, Post } from '@/features/feed/types';
import { PostsTab } from './PostsTab';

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

function post(overrides: Partial<Post> & Pick<Post, 'id' | 'sportId'>): Post {
  return {
    userId: 'user-1',
    userFullName: 'Jordan Lee',
    userAvatarUrl: null,
    postType: 'USER_FEED',
    groupId: null,
    content: 'my own post',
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
    createdAt: '2026-08-26T09:00:00Z',
    updatedAt: '2026-08-26T09:00:00Z',
    broadcastEndTime: null,
    ...overrides,
  };
}

function page<T>(content: T[]): PageResponse<T> {
  return {
    content,
    totalPages: 1,
    totalElements: content.length,
    number: 0,
    size: 20,
    first: true,
    last: true,
    numberOfElements: content.length,
    empty: content.length === 0,
  };
}

const sportProfileFixtures = [
  {
    id: 1,
    userId: 'user-1',
    sportId: 5,
    sportName: 'Soccer',
    skillLevel: null,
    yearsOfExperience: null,
    bio: null,
    attributes: null,
    isActive: true,
    createdAt: '2026-06-01T10:00:00Z',
    updatedAt: '2026-06-01T10:00:00Z',
  },
  {
    id: 2,
    userId: 'user-1',
    sportId: 6,
    sportName: 'Basketball',
    skillLevel: null,
    yearsOfExperience: null,
    bio: null,
    attributes: null,
    isActive: true,
    createdAt: '2026-06-01T10:00:00Z',
    updatedAt: '2026-06-01T10:00:00Z',
  },
];

function myPosts(): Post[] {
  return [
    post({ id: '1', sportId: 5, content: 'Football post #fridayrun', hashtags: ['fridayrun'] }),
    post({ id: '2', sportId: 6, content: 'Basketball post' }),
  ];
}

// B10/FEED-17: the profile feed is read by id cursor.
function cursorOf(posts: Post[]): CursorPage<Post> {
  return { content: posts, topId: posts[0]?.id ?? null, bottomId: posts[posts.length - 1]?.id ?? null, hasMore: false };
}

function mockGet(posts: Post[]) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/posts/mine') {
      return { data: { success: true, message: '', data: cursorOf(posts), timestamp: '' } };
    }
    if (url === '/sports/profiles') {
      return { data: { success: true, message: '', data: sportProfileFixtures, timestamp: '' } };
    }
    if (url.startsWith('/posts/') && url.endsWith('/comments')) {
      return { data: { success: true, message: '', data: page([]), timestamp: '' } };
    }
    if (/^\/posts\/\d+$/.test(url)) {
      const postId = url.split('/')[2];
      const found = posts.find((p) => p.id === postId);
      return { data: { success: true, message: '', data: found, timestamp: '' } };
    }
    throw new Error(`unexpected GET ${url}`);
  });
}

/**
 * PROFILE-10: `CreatePostForm`'s own `useUnsavedChangesGuard` calls `useBlocker`, which requires a
 * data router — same shape `useSettingsUnsavedGuard.test.tsx` (`features/groups/`) established.
 */
function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/', element: children }], { initialEntries: ['/'] });
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

describe('PostsTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setSession(testUser, 'access-token');
    useProfilePageStore.setState({ activeSport: null });
    mockGet(myPosts());
  });

  afterEach(() => {
    // Explicit unmount before clearing the session: Vitest runs afterEach
    // hooks inside-out (this file's hook before src/test/setup.ts's global
    // cleanup()), so without this, PostsTab briefly re-renders with
    // authStore.user === null while still mounted — and it non-null-asserts
    // user (guaranteed by ProtectedRoute in the real app), which throws.
    cleanup();
    vi.unstubAllGlobals();
    useAuthStore.getState().clearSession();
    useProfilePageStore.setState({ activeSport: null });
  });

  it('renders the composer and defaults to the first sport profile\'s posts (no "all" pill on this page)', async () => {
    render(<PostsTab />, { wrapper });
    expect(screen.getByRole('textbox', { name: 'Create a post' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    expect(screen.getByText('Football post')).toBeInTheDocument();
    expect(screen.queryByText('Basketball post')).not.toBeInTheDocument();
  });

  it('does not render a sport badge on post cards — the active pill already shows it', async () => {
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    // Neither of the two sports the fixture posts could be tagged with — real
    // confirmation the badge is suppressed, not just absent because of a
    // wrong sport. Labels come from getSportProfileConfig's fallback
    // title-case of the catalog key (test/setup.ts seeds id 5 -> 'football'),
    // not the fixture's own descriptive `sportName`.
    // Scoped to the cards: the composer's own sport chip (FEED-13) legitimately names the active sport.
    const card = screen.getByRole('article');
    expect(within(card).queryByText('Football')).not.toBeInTheDocument();
    expect(within(card).queryByText('Basketball')).not.toBeInTheDocument();
  });

  it('FEED-13: the composer has the sport chip (pre-filled with the active pill) and the location chip', async () => {
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    expect(screen.getByTestId('post-sport-trigger')).toHaveTextContent(/Football|Basketball/);
    expect(screen.getByTestId('post-community-trigger')).toBeEnabled();
  });

  it('FEED-17: load more sends the top and bottom id of everything loaded, and the pill still filters on the client', async () => {
    // jsdom has no IntersectionObserver; Feed's scroll sentinel needs one (the Load more button is the path under test).
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    const user = userEvent.setup();
    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation(async (url: string, config?: unknown) => {
      if (url === '/posts/mine') {
        const params = (config as { params?: { topId?: string } } | undefined)?.params ?? {};
        const data =
          params.topId === undefined
            ? { ...cursorOf([post({ id: '30', sportId: 5, content: 'Newest football' }), post({ id: '20', sportId: 6, content: 'Middle basketball' })]), hasMore: true }
            : cursorOf([post({ id: '10', sportId: 5, content: 'Older football' })]);
        return { data: { success: true, message: '', data, timestamp: '' } };
      }
      if (url === '/sports/profiles') {
        return { data: { success: true, message: '', data: sportProfileFixtures, timestamp: '' } };
      }
      throw new Error(`unexpected GET ${url}`);
    });
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.getByText('Newest football')).toBeInTheDocument());
    expect(screen.queryByText('Middle basketball')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /load more/i }));

    await waitFor(() => expect(screen.getByText('Older football')).toBeInTheDocument());
    expect(getSpy).toHaveBeenCalledWith('/posts/mine', { params: { size: 20, topId: '30', bottomId: '20' } });
    expect(screen.queryByText('Middle basketball')).not.toBeInTheDocument();
  });

  it('filters the list by the active sport pill', async () => {
    useProfilePageStore.setState({ activeSport: 'basketball' });
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    expect(screen.getByText('Basketball post')).toBeInTheDocument();
  });

  it('composer tags the new post with the active sport pill', async () => {
    useProfilePageStore.setState({ activeSport: 'basketball' });
    const user = userEvent.setup();
    mockGet(myPosts());
    vi.spyOn(apiClient, 'post').mockImplementation(async (url: string, body?: unknown) => {
      if (url === '/posts') {
        return {
          data: { success: true, message: '', data: post({ id: '99', sportId: 6, ...(body as object) }), timestamp: '' },
        };
      }
      throw new Error(`unexpected POST ${url}`);
    });
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));

    await user.type(screen.getByRole('textbox', { name: 'Create a post' }), 'New post');
    await user.click(screen.getByRole('button', { name: /^post$/i }));

    await waitFor(() =>
      expect(apiClient.post).toHaveBeenCalledWith('/posts', { content: 'New post', sportId: 6 }),
    );
  });

  it('composer omits sportId for a caller with zero sport profiles (no "all" pill to fall back to)', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/posts/mine') {
        return { data: { success: true, message: '', data: cursorOf([]), timestamp: '' } };
      }
      if (url === '/sports/profiles') {
        return { data: { success: true, message: '', data: [], timestamp: '' } };
      }
      throw new Error(`unexpected GET ${url}`);
    });
    vi.spyOn(apiClient, 'post').mockImplementation(async (url: string, body?: unknown) => {
      if (url === '/posts') {
        return { data: { success: true, message: '', data: post({ id: '99', sportId: 5, ...(body as object) }), timestamp: '' } };
      }
      throw new Error(`unexpected POST ${url}`);
    });
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.queryAllByRole('article')).toHaveLength(0));

    await user.type(screen.getByRole('textbox', { name: 'Create a post' }), 'New post');
    await user.click(screen.getByRole('button', { name: /^post$/i }));

    await waitFor(() =>
      expect(apiClient.post).toHaveBeenCalledWith('/posts', { content: 'New post', sportId: undefined }),
    );
  });

  it('like wiring calls the like endpoint for the clicked post', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { success: true, message: '', data: null, timestamp: '' } });
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));

    await user.click(screen.getAllByRole('button', { name: /like/i })[0]);

    expect(apiClient.post).toHaveBeenCalledWith('/posts/1/like');
  });

  it('delete wiring calls the delete endpoint for the clicked post', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: { success: true, message: '', data: null, timestamp: '' } });
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));

    await user.click(screen.getAllByRole('button', { name: /options/i })[0]);
    await user.click(screen.getByRole('menuitem', { name: /delete/i }));

    expect(apiClient.delete).toHaveBeenCalledWith('/posts/1');
  });

  it('opens the comment dialog for the clicked post and fetches its comments', async () => {
    const user = userEvent.setup();
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));

    await user.click(screen.getAllByRole('button', { name: /comment/i })[0]);

    // usePost's own initialData seeds from the mounted /posts/mine cache
    // (now a "post feed" family member per the cache-key fix above), so no
    // separate GET /posts/1 fires — the dialog opens instantly from cache.
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    expect(screen.getByRole('dialog')).toHaveTextContent('Football post');
    expect(apiClient.get).toHaveBeenCalledWith('/posts/1/comments', expect.anything());
  });

  it('opens the hashtag modal when a hashtag is clicked', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/posts/mine') {
        return { data: { success: true, message: '', data: cursorOf(myPosts()), timestamp: '' } };
      }
      if (url === '/sports/profiles') {
        return { data: { success: true, message: '', data: sportProfileFixtures, timestamp: '' } };
      }
      if (url === '/posts/hashtag/fridayrun') {
        return { data: { success: true, message: '', data: page([]), timestamp: '' } };
      }
      throw new Error(`unexpected GET ${url}`);
    });
    render(<PostsTab />, { wrapper });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));

    await user.click(screen.getByRole('button', { name: '#fridayrun' }));

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    expect(apiClient.get).toHaveBeenCalledWith(
      '/posts/hashtag/fridayrun',
      expect.anything(),
    );
  });
});
