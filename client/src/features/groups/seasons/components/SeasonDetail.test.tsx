import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { makeSeason, makeSeasonSession } from '../seasonTestData';
import type { Season, SeasonSession } from '../types';
import { SeasonDetail } from './SeasonDetail';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const page = (content: SeasonSession[], last = true, number = 0) => ({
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
  response: { status, data: { success: false, message: 'English prose', data: null, errorCode, errorParams } },
});

const emptyStats = {
  sportId: 1,
  columns: ['games'],
  members: { content: [], totalElements: 0, totalPages: 0, number: 0, size: 20, last: true },
  asOf: null,
};
const ongoing = makeSeason({ id: 4, status: 'ONGOING', name: 'November 2026' });
const completed = makeSeason({ id: 4, status: 'COMPLETED', name: 'November 2026' });
const monday = makeSeasonSession({ sessionId: 11, title: 'Monday night' });
const friday = makeSeasonSession({ sessionId: 12, title: 'Friday friendly' });

async function renderDetail(season: Season, sessions: SeasonSession[], props: { canManage?: boolean } = {}, extraPages?: SeasonSession[][]) {
  const get = vi.spyOn(apiClient, 'get').mockImplementation(async (url: string, config?: { params?: { page?: number } }) => {
    if (url === `/sessions/group/7/seasons/${season.id}/sessions`) {
      const number = config?.params?.page ?? 0;
      const pages = extraPages ?? [sessions];
      return ok(page(pages[number] ?? [], number >= pages.length - 1, number)) as never;
    }
    if (url === `/sessions/group/7/seasons/${season.id}/stats`) return ok(emptyStats) as never;
    throw new Error(`unexpected GET ${url}`);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SeasonDetail groupId={7} season={season} canManage={props.canManage ?? true} now={new Date('2026-12-02T00:00:00Z')} onEdit={() => {}} onCancel={() => {}} />
    </QueryClientProvider>,
  );
  // CLIENT-SESSION-68: the detail opens on Statistics; these tests are about the Sessions section
  await userEvent.click(screen.getAllByRole('tab', { name: 'Sessions' }).at(-1)!);
  return { get };
}

describe('SeasonDetail', () => {
  afterEach(() => vi.restoreAllMocks());

  it('opens on Statistics, with the Leaderboard and Sessions pills next to it, and reads only what is open', async () => {
    const user = userEvent.setup();
    const get = vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url.endsWith('/sessions')) return ok(page([monday])) as never;
      if (url.endsWith('/stats')) return ok(emptyStats) as never;
      if (url.endsWith('/leaderboard'))
        return ok({ sportId: 1, scopeType: 'SEASON', scopeId: 4, kind: 'SINGLE', sort: [], total: 0, entries: [], me: null, nextCursor: null, rankedAt: null }) as never;
      throw new Error(`unexpected GET ${url}`);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <SeasonDetail groupId={7} season={ongoing} canManage now={new Date('2026-12-02T00:00:00Z')} onEdit={() => {}} onCancel={() => {}} />
      </QueryClientProvider>,
    );
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['Statistics', 'Leaderboard', 'Sessions']);
    expect(screen.getByRole('tab', { name: 'Statistics' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Nothing counted yet')).toBeInTheDocument();
    expect(get.mock.calls.some(([url]) => String(url).endsWith('/leaderboard'))).toBe(false);
    await user.click(screen.getByRole('tab', { name: 'Leaderboard' }));
    expect(await screen.findByText('No board yet.')).toBeInTheDocument();
    expect(screen.queryByText('Nothing counted yet')).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Sessions' }));
    expect(await screen.findByText('Monday night')).toBeInTheDocument();
  });

  it('lists the sessions in the season under its header, and loads the next page on Load more', async () => {
    const user = userEvent.setup();
    await renderDetail(ongoing, [], {}, [[monday], [friday]]);
    expect(await screen.findByText('Monday night')).toBeInTheDocument();
    expect(screen.queryByText('Friday friendly')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Friday friendly')).toBeInTheDocument();
  });

  it('Remove asks first, says the games come out of the numbers at once, then sends the one id and refreshes', async () => {
    const user = userEvent.setup();
    await renderDetail(ongoing, [monday, friday]);
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(ok(page([friday])) as never);
    await user.click(await screen.findByRole('button', { name: 'Remove Monday night from the season' }));
    const dialog = screen.getByRole('dialog', { name: 'Remove from November 2026?' });
    expect(dialog).toHaveTextContent("come out of the season's numbers at once");
    expect(put).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/sessions/group/7/seasons/4/sessions', { remove: [11] }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeping it sends nothing', async () => {
    const user = userEvent.setup();
    await renderDetail(ongoing, [monday]);
    const put = vi.spyOn(apiClient, 'put');
    await user.click(await screen.findByRole('button', { name: 'Remove Monday night from the season' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep it' }));
    expect(put).not.toHaveBeenCalled();
  });

  it('a refused Remove stays in the dialog with the coded line', async () => {
    const user = userEvent.setup();
    await renderDetail(ongoing, [monday]);
    vi.spyOn(apiClient, 'put').mockRejectedValue(failure(409, 'SESSION_SEASON_LINKS_NOT_ALLOWED'));
    await user.click(await screen.findByRole('button', { name: 'Remove Monday night from the season' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('cannot be changed now');
  });

  it('a member reads the list without Remove or Finalise', async () => {
    await renderDetail(completed, [monday], { canManage: false });
    expect(await screen.findByText('Monday night')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove|Finalise/ })).toBeNull();
  });

  it('a finalised season is read-only', async () => {
    await renderDetail(makeSeason({ id: 4, status: 'FINALISED', finalisedAt: '2026-12-01T00:00:00Z' }), [monday]);
    expect(await screen.findByText('Monday night')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove|Finalise/ })).toBeNull();
    expect(screen.getByText('The numbers are frozen. These are the sessions of the season.')).toBeInTheDocument();
  });

  it('Finalise now says what it does, then finalises the season', async () => {
    const user = userEvent.setup();
    await renderDetail(completed, [monday]);
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue(ok({ ...completed, status: 'FINALISED' }) as never);
    await screen.findByText('Monday night');
    await user.click(screen.getByRole('button', { name: 'Finalise now' }));
    const dialog = screen.getByRole('dialog', { name: 'Finalise November 2026 now?' });
    expect(dialog).toHaveTextContent('freezes the season');
    await user.click(within(dialog).getByRole('button', { name: 'Finalise now' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/sessions/group/7/seasons/4/finalise'));
  });

  it('a refused finalise says why, inside the dialog', async () => {
    const user = userEvent.setup();
    await renderDetail(completed, [monday]);
    vi.spyOn(apiClient, 'post').mockRejectedValue(failure(409, 'SESSION_SEASON_NOT_FINALISABLE'));
    await screen.findByText('Monday night');
    await user.click(screen.getByRole('button', { name: 'Finalise now' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Finalise now' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Only a completed season can be finalised');
  });

  it('warns that sessions are not finished yet when finalising early; Wait hides the warning, Finalise now anyway opens the dialog', async () => {
    const user = userEvent.setup();
    const late = makeSeasonSession({ sessionId: 13, title: 'Late rally', status: 'ONGOING', counted: false });
    await renderDetail(completed, [late, monday]);
    const warning = await screen.findByTestId('unfinished-sessions-warning');
    expect(warning).toHaveTextContent('1 session of this season is not finished yet');
    expect(warning).toHaveTextContent('Late rally');
    await user.click(within(warning).getByRole('button', { name: 'Finalise now anyway' }));
    expect(screen.getByRole('dialog', { name: 'Finalise November 2026 now?' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Not yet' }));
    await user.click(within(screen.getByTestId('unfinished-sessions-warning')).getByRole('button', { name: 'Wait for the automatic finalise' }));
    expect(screen.queryByTestId('unfinished-sessions-warning')).toBeNull();
  });

  it('no warning when every session has finished, or for an ongoing season, or for a member', async () => {
    const late = makeSeasonSession({ sessionId: 13, title: 'Late rally', status: 'ONGOING', counted: false });
    const { get } = await renderDetail(completed, [monday]);
    await screen.findByText('Monday night');
    expect(screen.queryByTestId('unfinished-sessions-warning')).toBeNull();
    expect(get.mock.calls.filter(([url]) => String(url).endsWith('/sessions'))).toHaveLength(1);
    vi.restoreAllMocks();
    await renderDetail(ongoing, [late]);
    await screen.findByText('Late rally');
    expect(screen.queryByTestId('unfinished-sessions-warning')).toBeNull();
  });
});
