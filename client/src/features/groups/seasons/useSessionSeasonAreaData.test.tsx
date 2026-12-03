import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { makeFittingSeason } from './seasonTestData';
import { useSessionSeasonAreaData } from './useSessionSeasonAreaData';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const owner = [{ id: 7, currentUserRole: 'group_owner' }];
const member = [{ id: 7, currentUserRole: 'group_member' }];
const session = { id: 40, groupId: 7, status: 'SCHEDULED' as const };

function setup(args: Parameters<typeof useSessionSeasonAreaData>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useSessionSeasonAreaData(...args), { wrapper });
}

describe('useSessionSeasonAreaData', () => {
  afterEach(() => vi.restoreAllMocks());

  it('an owner of a session that is in the season gets Remove; the confirmation opens first and then removes the session', async () => {
    const season = makeFittingSeason({ inSeason: true });
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(ok([season]) as never);
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(ok({}) as never);
    const { result } = setup([session, owner, true]);
    await waitFor(() =>
      expect(result.current?.state).toEqual({ kind: 'manager', action: 'REMOVE', season }),
    );
    expect(get).toHaveBeenCalledWith('/sessions/40/seasons/fitting');

    act(() => result.current?.onAction('REMOVE', season));
    expect(result.current?.removing).toEqual(season);
    expect(put).not.toHaveBeenCalled();

    act(() => result.current?.onConfirmRemove());
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/sessions/group/7/seasons/1/sessions', { remove: [40] }),
    );
    await waitFor(() => expect(result.current?.removing).toBeNull());
  });

  it('Add and Re-add act at once with the session id', async () => {
    const season = makeFittingSeason({ inSeason: false, collectionMode: 'AUTO' });
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok([season]) as never);
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue(ok({}) as never);
    const { result } = setup([session, owner, true]);
    await waitFor(() => expect(result.current?.state).toMatchObject({ action: 'READD' }));
    act(() => result.current?.onAction('READD', season));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/sessions/group/7/seasons/1/sessions', { add: [40] }),
    );
  });

  it('a member reads the hint and never gets a button', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(
      ok([makeFittingSeason({ inSeason: true })]) as never,
    );
    const { result } = setup([session, member, true]);
    await waitFor(() =>
      expect(result.current?.state).toEqual({
        kind: 'member',
        season: makeFittingSeason({ inSeason: true }),
      }),
    );
  });

  it('a refused change shows the coded line for the reason', async () => {
    const season = makeFittingSeason({ inSeason: false, collectionMode: 'MANUAL' });
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok([season]) as never);
    vi.spyOn(apiClient, 'put').mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          success: false,
          message: 'English prose',
          data: null,
          errorCode: 'SESSION_SEASON_SESSION_INVALID',
          errorParams: { reason: 'OUT_OF_RANGE' },
        },
      },
    });
    const { result } = setup([session, owner, true]);
    await waitFor(() => expect(result.current?.state).toMatchObject({ action: 'ADD' }));
    act(() => result.current?.onAction('ADD', season));
    await waitFor(() =>
      expect(result.current?.errorText).toBe('That session ends outside the season.'),
    );
  });

  it('a standalone session, a viewer outside the group and a closed modal ask nothing and show no area', () => {
    const get = vi.spyOn(apiClient, 'get');
    expect(
      setup([{ id: 40, groupId: null, status: 'SCHEDULED' }, owner, true]).result.current,
    ).toBeNull();
    expect(setup([session, [], true]).result.current).toBeNull();
    expect(setup([undefined, owner, true]).result.current).toBeNull();
    setup([session, owner, false]);
    expect(get).not.toHaveBeenCalled();
  });

  it('a cancelled session and a draft are not asked about: the area is disabled with the reason', () => {
    const get = vi.spyOn(apiClient, 'get');
    expect(setup([{ ...session, status: 'CANCELLED' }, owner, true]).result.current?.state).toEqual(
      { kind: 'managerDisabled', reason: 'CANCELLED' },
    );
    expect(setup([{ ...session, status: 'PREPARING' }, owner, true]).result.current?.state).toEqual(
      { kind: 'managerDisabled', reason: 'DRAFT' },
    );
    expect(get).not.toHaveBeenCalled();
  });
});
