import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import { useFriendsPageStore } from '@/app/friendsPageStore';
import { useUserCardStore } from '@/app/userCardStore';
import type { FriendshipStatus, UserInfo } from '@/features/friends/types';
import { USER_CARD_HOVER_DELAY_MS, UserName } from './UserName';

const info: UserInfo = {
  id: 'priya',
  fullName: 'Priya Shah',
  username: 'priyashah',
  avatarUrl: null,
  coverUrl: null,
  bio: 'Plays most weekends.',
  activeSportIds: [],
};

function envelope<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

/** Answers the two GETs the card makes; `status` is what U36's endpoint says. */
function mockBackend(status: FriendshipStatus, requestId: string | null = null) {
  const get = vi.spyOn(apiClient, 'get').mockImplementation((url: string) => {
    if (url === '/users/priya/relationship')
      return Promise.resolve(envelope({ status, requestId }));
    if (url === '/users/priya') return Promise.resolve(envelope(info));
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
  const post = vi.spyOn(apiClient, 'post').mockResolvedValue(envelope(null));
  const put = vi.spyOn(apiClient, 'put').mockResolvedValue(envelope(null));
  const del = vi.spyOn(apiClient, 'delete').mockResolvedValue(envelope(null));
  return { get, post, put, del };
}

function renderName(props: { userId?: string | null; onParentClick?: () => void } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const userId = 'userId' in props ? props.userId : 'priya';
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route
            path="/home"
            element={
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stands in for a clickable row around the name
              <div onClick={props.onParentClick}>
                <UserName userId={userId} name="Priya Shah" />
              </div>
            }
          />
          <Route path="/friends" element={<div>Friends page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function signIn(id = 'me') {
  useAuthStore.setState({
    user: {
      id,
      email: 'me@example.com',
      firstName: 'Me',
      lastName: 'Self',
      username: 'me',
      phoneNumber: null,
      avatarUrl: null,
      roles: ['USER'],
    },
  });
}

describe('UserName (FRIEND-4)', () => {
  beforeEach(() => {
    signIn();
    useFriendsPageStore.setState({ selectedPersonId: undefined });
    useUserCardStore.setState({ openCardId: null });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (window as { matchMedia?: unknown }).matchMedia;
    useAuthStore.setState({ user: null });
  });

  it('is plain text with no id', () => {
    renderName({ userId: null });
    expect(screen.getByText('Priya Shah')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Priya Shah' })).not.toBeInTheDocument();
  });

  it('is plain text when nobody is signed in (a public shared page)', () => {
    useAuthStore.setState({ user: null });
    renderName();
    expect(screen.queryByRole('button', { name: 'Priya Shah' })).not.toBeInTheDocument();
  });

  it('makes no request until the card is opened', () => {
    const { get } = mockBackend('NONE');
    renderName();
    expect(screen.getByRole('button', { name: 'Priya Shah' })).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('opens on a click with the profile, and the click does not reach the row around the name', async () => {
    mockBackend('NONE');
    const onParentClick = vi.fn();
    const user = userEvent.setup();
    renderName({ onParentClick });

    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));

    expect(await screen.findByText('Plays most weekends.')).toBeInTheDocument();
    expect(screen.getByText('@priyashah')).toBeInTheDocument();
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it('opens from the keyboard (Enter)', async () => {
    mockBackend('NONE');
    const user = userEvent.setup();
    renderName();
    screen.getByRole('button', { name: 'Priya Shah' }).focus();

    await user.keyboard('{Enter}');

    expect(await screen.findByText('Plays most weekends.')).toBeInTheDocument();
  });

  it('opens by itself after the mouse rests on the name for 1 second, and not before', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockBackend('NONE');
    renderName();
    const name = screen.getByRole('button', { name: 'Priya Shah' });

    fireEvent.pointerEnter(name, { pointerType: 'mouse', clientX: 40, clientY: 40 });
    act(() => {
      vi.advanceTimersByTime(USER_CARD_HOVER_DELAY_MS - 100);
    });
    expect(screen.queryByTestId('user-info-card')).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(await screen.findByTestId('user-info-card')).toBeInTheDocument();
  });

  it('the hover delay is one second, and a touch or pen pointer never opens the card by hovering', () => {
    expect(USER_CARD_HOVER_DELAY_MS).toBe(1000);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockBackend('NONE');
    renderName();
    const name = screen.getByRole('button', { name: 'Priya Shah' });
    fireEvent.pointerEnter(name, { pointerType: 'touch', clientX: 40, clientY: 40 });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByTestId('user-info-card')).not.toBeInTheDocument();
  });

  it('leaving before the delay cancels the hover open', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockBackend('NONE');
    renderName();
    const name = screen.getByRole('button', { name: 'Priya Shah' });

    fireEvent.pointerEnter(name, { pointerType: 'mouse', clientX: 40, clientY: 40 });
    act(() => {
      vi.advanceTimersByTime(USER_CARD_HOVER_DELAY_MS / 2);
    });
    fireEvent.pointerLeave(name, { pointerType: 'mouse' });
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.queryByTestId('user-info-card')).not.toBeInTheDocument();
  });

  it('NONE -> "Add friend" sends the request to this user', async () => {
    const { post } = mockBackend('NONE');
    const user = userEvent.setup();
    renderName();
    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));

    await user.click(await screen.findByRole('button', { name: 'Add friend' }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/users/friends/requests', { receiverId: 'priya' }),
    );
  });

  it('PENDING_SENT -> "Cancel request" cancels with the request id from the relationship', async () => {
    const { del } = mockBackend('PENDING_SENT', 'req-9');
    const user = userEvent.setup();
    renderName();
    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));

    await user.click(await screen.findByRole('button', { name: 'Cancel request' }));

    await waitFor(() => expect(del).toHaveBeenCalledWith('/users/friends/requests/req-9'));
  });

  it('PENDING_RECEIVED -> "Accept" and "Decline" use the request id', async () => {
    const { put } = mockBackend('PENDING_RECEIVED', 'req-7');
    const user = userEvent.setup();
    renderName();
    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));

    await user.click(await screen.findByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/users/friends/requests/req-7/accept'));

    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/users/friends/requests/req-7/decline'));
  });

  it('FRIENDS -> "Chat" selects the friend on the Friends page and goes there', async () => {
    mockBackend('FRIENDS');
    const user = userEvent.setup();
    renderName();
    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));

    await user.click(await screen.findByRole('button', { name: 'Chat' }));

    expect(useFriendsPageStore.getState().selectedPersonId).toBe('priya');
    expect(await screen.findByText('Friends page')).toBeInTheDocument();
  });

  it("the signed-in user's own name opens a card with no friend actions and no relationship request", async () => {
    signIn('priya');
    const { get } = mockBackend('NONE');
    const user = userEvent.setup();
    renderName();

    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));

    expect(await screen.findByText('Plays most weekends.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add friend' })).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith('/users/priya/relationship');
  });

  it('opening another name closes the open card: at most one card at a time (click, then hover)', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url: string) => {
      const id = url.split('/')[2];
      return Promise.resolve(
        envelope({
          ...info,
          id,
          fullName: id === 'priya' ? 'Priya Shah' : 'Sam Ito',
          bio: `Bio of ${id}`,
        }),
      );
    });
    const user = userEvent.setup();
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <UserName userId="priya" name="Priya Shah" />
          <UserName userId="sam" name="Sam Ito" />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));
    expect(await screen.findByText('Bio of priya')).toBeInTheDocument();

    fireEvent.pointerEnter(screen.getByRole('button', { name: 'Sam Ito' }), {
      pointerType: 'mouse',
      clientX: 10,
      clientY: 10,
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, USER_CARD_HOVER_DELAY_MS + 100));
    });

    expect(await screen.findByText('Bio of sam')).toBeInTheDocument();
    expect(screen.queryByText('Bio of priya')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('user-info-card')).toHaveLength(1);
  });

  it('opening another name by click also leaves one card', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation((url: string) => {
      const id = url.split('/')[2];
      return Promise.resolve(envelope({ ...info, id, bio: `Bio of ${id}` }));
    });
    const user = userEvent.setup();
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <UserName userId="priya" name="Priya Shah" />
          <UserName userId="sam" name="Sam Ito" />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));
    expect(await screen.findByText('Bio of priya')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sam Ito' }));

    expect(await screen.findByText('Bio of sam')).toBeInTheDocument();
    expect(screen.queryByText('Bio of priya')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('user-info-card')).toHaveLength(1);
  });

  it('scrolling the page (or any panel) closes the card, but scrolling inside the card does not', async () => {
    mockBackend('NONE');
    const user = userEvent.setup();
    renderName();
    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));
    const card = await screen.findByTestId('user-info-card');

    fireEvent.scroll(card);
    expect(screen.getByTestId('user-info-card')).toBeInTheDocument();

    fireEvent.scroll(document.body);
    await waitFor(() => expect(screen.queryByTestId('user-info-card')).not.toBeInTheDocument());
  });

  it('below md the card is centered horizontally; from md up it aligns to the pointer', async () => {
    const matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    vi.stubGlobal('matchMedia', matchMedia);
    window.matchMedia = matchMedia as never;
    mockBackend('NONE');
    const user = userEvent.setup();
    renderName();
    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));
    const card = await screen.findByTestId('user-info-card');
    expect(card.closest('[data-slot="popover-content"]')).toHaveAttribute('data-align', 'center');
  });

  it('from md up the card aligns to the start (at the pointer)', async () => {
    mockBackend('NONE');
    const user = userEvent.setup();
    renderName();
    await user.click(screen.getByRole('button', { name: 'Priya Shah' }));
    const card = await screen.findByTestId('user-info-card');
    expect(card.closest('[data-slot="popover-content"]')).toHaveAttribute('data-align', 'start');
  });
});
