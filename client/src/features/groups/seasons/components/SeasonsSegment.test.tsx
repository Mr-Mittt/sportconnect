import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { makeSeason, seasonDefaults } from '../seasonTestData';
import type { Season } from '../types';
import { SeasonsSegment } from './SeasonsSegment';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const page = (content: Season[], last = true, number = 0) => ({
  content,
  totalElements: content.length,
  totalPages: last ? 1 : 2,
  number,
  size: 20,
  first: number === 0,
  last,
  numberOfElements: content.length,
  empty: content.length === 0,
});
const failure = (status: number, errorCode: string, errorParams?: Record<string, unknown>) => ({
  isAxiosError: true,
  response: {
    status,
    data: { success: false, message: 'English prose', data: null, errorCode, errorParams },
  },
});

const ongoing = makeSeason({
  id: 1,
  name: 'Autumn ladder',
  status: 'ONGOING',
  startAt: '2026-11-01T00:00:00.000Z',
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  inheritRanks: true,
});
const scheduled = makeSeason({
  id: 2,
  name: 'Winter cup',
  status: 'SCHEDULED',
  collectionMode: 'MANUAL',
});
const finalised = makeSeason({
  id: 3,
  name: 'Summer cup',
  status: 'FINALISED',
  startDate: '2026-08-01',
  endDate: '2026-08-15',
  finalisedAt: '2026-09-01T00:00:00Z',
});

interface Options {
  all?: Season[];
  open?: Season[];
  allPages?: Season[][];
  listError?: unknown;
}

/** The seasons reads: the list answers by its status filter (an open filter gets the open seasons), one season by id, the defaults. */
function route(options: Options = {}) {
  const all = options.all ?? [ongoing, scheduled, finalised];
  const open =
    options.open ??
    all.filter((season) => season.status === 'SCHEDULED' || season.status === 'ONGOING');
  return vi
    .spyOn(apiClient, 'get')
    .mockImplementation(
      async (url: string, config?: { params?: { status?: string[]; page?: number } }) => {
        if (url === '/sessions/group/7/seasons/defaults') return ok(seasonDefaults) as never;
        if (url === '/sessions/group/7/seasons') {
          if (options.listError !== undefined) throw options.listError;
          const status = config?.params?.status;
          if (status === undefined) {
            const pages = options.allPages;
            return ok(
              pages
                ? page(
                    pages[config?.params?.page ?? 0],
                    (config?.params?.page ?? 0) >= pages.length - 1,
                    config?.params?.page ?? 0,
                  )
                : page(all),
            ) as never;
          }
          return ok(
            page(
              status.includes('COMPLETED')
                ? all.filter((season) =>
                    ['COMPLETED', 'FINALISED', 'CANCELLED'].includes(season.status),
                  )
                : open,
            ),
          ) as never;
        }
        const match = url.match(/^\/sessions\/group\/7\/seasons\/(\d+)$/);
        if (match) {
          const found = [...all, ...open].find((season) => season.id === Number(match[1]));
          if (found === undefined) throw failure(404, 'SESSION_SEASON_NOT_FOUND');
          return ok(found) as never;
        }
        throw new Error('unexpected ' + url);
      },
    );
}

function renderSegment(props: Partial<React.ComponentProps<typeof SeasonsSegment>> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<SeasonsSegment groupId={7} canManage {...props} />, { wrapper });
}

const row = (name: string) => screen.findByRole('button', { name: `Open ${name}` });

describe('SeasonsSegment', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useSettingsDirtyStore.setState({ dirty: { seasonForm: false, groupGeo: false, statistics: false, rankingSingle: false, rankingPair: false }, blinking: null });
  });

  it('lists the seasons with their status, dates and how they count, and an owner or admin can create one', async () => {
    route({ all: [ongoing, scheduled, finalised], open: [ongoing] });
    renderSegment();
    const first = await row('Autumn ladder');
    expect(within(first).getByTestId('season-status')).toHaveTextContent('Ongoing');
    expect(first).toHaveTextContent('Nov 1 – Nov 30, 2026');
    expect(first).toHaveTextContent("From the group's ranks");
    expect(await row('Winter cup')).toHaveTextContent('Manual');
    expect(screen.getByRole('button', { name: 'Create season' })).toBeEnabled();
  });

  it('a member reads the list and has no Create', async () => {
    route();
    renderSegment({ canManage: false });
    await row('Autumn ladder');
    expect(screen.queryByRole('button', { name: 'Create season' })).toBeNull();
  });

  it('two open seasons disable Create and say why', async () => {
    route();
    renderSegment();
    await row('Autumn ladder');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Create season' })).toBeDisabled(),
    );
    expect(
      screen.getByText(
        'A group can have at most 2 open seasons. Cancel or finish one to create another.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create season' })).toHaveAttribute(
      'aria-describedby',
      'season-limit',
    );
  });

  it('one open season leaves Create enabled and no hint', async () => {
    route({ all: [ongoing, finalised] });
    renderSegment();
    await row('Autumn ladder');
    expect(screen.getByRole('button', { name: 'Create season' })).toBeEnabled();
    expect(screen.queryByText(/at most 2 open seasons/)).toBeNull();
  });

  it('the Open and Finished filters ask the server for their statuses', async () => {
    const user = userEvent.setup();
    const get = route();
    renderSegment();
    await row('Autumn ladder');
    await user.click(screen.getByRole('button', { name: 'Finished' }));
    await row('Summer cup');
    expect(screen.queryByRole('button', { name: 'Open Autumn ladder' })).toBeNull();
    expect(get).toHaveBeenCalledWith('/sessions/group/7/seasons', {
      params: { status: ['COMPLETED', 'FINALISED', 'CANCELLED'], page: 0, size: 20 },
    });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await row('Winter cup');
    expect(screen.getByRole('button', { name: 'Open', pressed: true })).toBeInTheDocument();
  });

  it('a group with no season says so, with Create for an owner or admin, and none for a member', async () => {
    route({ all: [], open: [] });
    const { unmount } = renderSegment();
    expect(await screen.findByText('No season yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create season' })).toBeEnabled();
    unmount();
    renderSegment({ canManage: false });
    expect(await screen.findByText('No season yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create season' })).toBeNull();
  });

  it('an empty filter names the filter, not the whole group', async () => {
    const user = userEvent.setup();
    route({ all: [finalised], open: [] });
    renderSegment();
    await row('Summer cup');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByText('No open season')).toBeInTheDocument();
  });

  it('a failed list shows its line with Try again', async () => {
    route({ listError: failure(403, 'SESSION_GROUP_MEMBER_REQUIRED') });
    renderSegment();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('Load more asks for the next page', async () => {
    const user = userEvent.setup();
    route({ allPages: [[ongoing], [finalised]], open: [ongoing] });
    renderSegment();
    await row('Autumn ladder');
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await row('Summer cup');
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('opening a season shows its header in place of the list, and Back returns to the list', async () => {
    const user = userEvent.setup();
    route();
    renderSegment();
    await user.click(await row('Winter cup'));
    expect(await screen.findByRole('heading', { name: 'Winter cup' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open Autumn ladder' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to the seasons' }));
    await row('Autumn ladder');
  });

  it('creates a season: the form starts from the defaults, sends the body and opens the new season', async () => {
    const user = userEvent.setup();
    const created = makeSeason({
      id: 9,
      name: 'December',
      startDate: '2026-12-03',
      endDate: '2026-12-31',
    });
    route({ all: [ongoing, finalised, created], open: [ongoing] });
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(ok(created));
    renderSegment();
    await row('Autumn ladder');
    await user.click(screen.getByRole('button', { name: 'Create season' }));
    expect(await screen.findByRole('heading', { name: 'Create a season' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'December');
    await user.type(screen.getByLabelText('Start date'), '2026-12-03');
    await user.type(screen.getByLabelText('Last day (included)'), '2026-12-31');
    await user.click(screen.getByRole('button', { name: 'Create season' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/sessions/group/7/seasons', {
        name: 'December',
        startDate: '2026-12-03',
        endDate: '2026-12-31',
        collectionMode: 'AUTO',
        inheritRanks: false,
      }),
    );
    expect(await screen.findByRole('heading', { name: 'December' })).toBeInTheDocument();
  });

  it('an overlap names the clashing season above the form and keeps the draft', async () => {
    const user = userEvent.setup();
    route({ all: [ongoing, finalised], open: [ongoing] });
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      failure(409, 'SESSION_SEASON_OVERLAP', {
        seasonId: 1,
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }),
    );
    renderSegment();
    await row('Autumn ladder');
    await user.click(screen.getByRole('button', { name: 'Create season' }));
    await screen.findByRole('heading', { name: 'Create a season' });
    await user.type(screen.getByLabelText('Name'), 'December');
    await user.type(screen.getByLabelText('Start date'), '2026-12-03');
    await user.type(screen.getByLabelText('Last day (included)'), '2026-12-31');
    await user.click(screen.getByRole('button', { name: 'Create season' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'These dates overlap with season "Autumn ladder" (Nov 1 – Nov 30, 2026). Pick dates that do not.',
    );
    expect(screen.getByLabelText('Name')).toHaveValue('December');
  });

  it('Discard on the create form returns to the list without a request', async () => {
    const user = userEvent.setup();
    route({ all: [finalised], open: [] });
    const post = vi.spyOn(apiClient, 'post');
    renderSegment();
    await row('Summer cup');
    await user.click(screen.getByRole('button', { name: 'Create season' }));
    await screen.findByRole('heading', { name: 'Create a season' });
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await row('Summer cup');
    expect(post).not.toHaveBeenCalled();
  });

  it('edits a scheduled season: Edit opens the form on the season, Save sends the change and shows the season again', async () => {
    const user = userEvent.setup();
    route();
    const put = vi
      .spyOn(apiClient, 'put')
      .mockResolvedValue(ok(makeSeason({ id: 2, name: 'Winter cup 2' })));
    renderSegment();
    await user.click(await row('Winter cup'));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(await screen.findByRole('heading', { name: 'Edit season' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Winter cup');
    await user.type(screen.getByLabelText('Name'), ' 2');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/sessions/group/7/seasons/2',
        expect.objectContaining({ name: 'Winter cup 2', collectionMode: 'MANUAL' }),
      ),
    );
  });

  it('Discard on the edit form returns to the season, not the list', async () => {
    const user = userEvent.setup();
    route();
    renderSegment();
    await user.click(await row('Winter cup'));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByRole('heading', { name: 'Edit season' });
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(await screen.findByRole('heading', { name: 'Winter cup' })).toBeInTheDocument();
  });

  it('cancelling asks first: Keep the season changes nothing, Cancel season sends the cancel', async () => {
    const user = userEvent.setup();
    route();
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue(ok(makeSeason({ id: 1, status: 'CANCELLED' })));
    renderSegment();
    await user.click(await row('Autumn ladder'));
    await user.click(await screen.findByRole('button', { name: 'Cancel season' }));
    const dialog = screen.getByRole('dialog', { name: 'Cancel Autumn ladder?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep the season' }));
    expect(post).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cancel season' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel season' }),
    );
    await waitFor(() => expect(post).toHaveBeenCalledWith('/sessions/group/7/seasons/1/cancel'));
  });

  it('a season that is gone shows its line and Try again', async () => {
    const user = userEvent.setup();
    route({ all: [ongoing, scheduled, finalised] });
    renderSegment();
    const open = await row('Winter cup');
    // the season disappears between the list and the detail
    vi.spyOn(apiClient, 'get').mockRejectedValue(failure(404, 'SESSION_SEASON_NOT_FOUND'));
    await user.click(open);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This season is not available any more.',
    );
  });

  describe('Leave without saving', () => {
    async function openCreate(user: ReturnType<typeof userEvent.setup>) {
      route({ all: [finalised], open: [] });
      renderSegment();
      await row('Summer cup');
      await user.click(screen.getByRole('button', { name: 'Create season' }));
      await screen.findByRole('heading', { name: 'Create a season' });
    }

    it('Back from an untouched form goes straight to the list', async () => {
      const user = userEvent.setup();
      await openCreate(user);
      await user.click(screen.getByRole('button', { name: 'Back to the seasons' }));
      await row('Summer cup');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('Back with something entered asks "Leave without saving?": Keep editing stays with the draft, Leave goes to the list', async () => {
      const user = userEvent.setup();
      await openCreate(user);
      await user.type(screen.getByLabelText('Name'), 'December');
      await user.click(screen.getByRole('button', { name: 'Back to the seasons' }));
      const dialog = screen.getByRole('dialog', { name: 'Leave without saving?' });
      expect(dialog).toHaveTextContent('This season has not been saved.');
      await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
      expect(screen.getByLabelText('Name')).toHaveValue('December');
      await user.click(screen.getByRole('button', { name: 'Back to the seasons' }));
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave' }));
      await row('Summer cup');
    });

    it('Discard asks the same, and leaves without a request', async () => {
      const user = userEvent.setup();
      const post = vi.spyOn(apiClient, 'post');
      await openCreate(user);
      await user.type(screen.getByLabelText('Name'), 'December');
      await user.click(screen.getByRole('button', { name: 'Discard' }));
      await user.click(within(screen.getByRole('dialog', { name: 'Leave without saving?' })).getByRole('button', { name: 'Leave' }));
      await row('Summer cup');
      expect(post).not.toHaveBeenCalled();
    });

    it('an edit asks only after a change, and Leave returns to the season (not the list)', async () => {
      const user = userEvent.setup();
      route();
      renderSegment();
      await user.click(await row('Winter cup'));
      await user.click(await screen.findByRole('button', { name: 'Edit' }));
      await screen.findByRole('heading', { name: 'Edit season' });
      await user.click(screen.getByRole('button', { name: 'Discard' })); // nothing changed: no question
      expect(await screen.findByRole('heading', { name: 'Winter cup' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      await screen.findByRole('heading', { name: 'Edit season' });
      await user.type(screen.getByLabelText('Name'), ' 2');
      await user.click(screen.getByRole('button', { name: 'Back to the seasons' }));
      await user.click(within(screen.getByRole('dialog', { name: 'Leave without saving?' })).getByRole('button', { name: 'Leave' }));
      expect(await screen.findByRole('heading', { name: 'Winter cup' })).toBeInTheDocument();
    });

    it('a saved season leaves without a question (the form is gone, its state is clean)', async () => {
      const user = userEvent.setup();
      const created = makeSeason({ id: 9, name: 'December' });
      route({ all: [finalised, created], open: [] });
      vi.spyOn(apiClient, 'post').mockResolvedValue(ok(created));
      renderSegment();
      await row('Summer cup');
      await user.click(screen.getByRole('button', { name: 'Create season' }));
      await screen.findByRole('heading', { name: 'Create a season' });
      await user.type(screen.getByLabelText('Name'), 'December');
      await user.type(screen.getByLabelText('Start date'), '2026-12-03');
      await user.type(screen.getByLabelText('Last day (included)'), '2026-12-31');
      await user.click(screen.getByRole('button', { name: 'Create season' }));
      expect(await screen.findByRole('heading', { name: 'December' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Back to the seasons' }));
      await row('Summer cup');
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
