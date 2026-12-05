import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import badminton from '../recordSchema/badminton-record-schema-v1.json';
import type { Session } from '../types';
import { useSessionResultData } from './useSessionResultData';

vi.mock('@/shared/hooks/useResultSchema', () => ({ useResultSchema: () => ({ data: badminton }) }));
vi.mock('@/shared/hooks/useSportCatalog', () => ({ useSportCatalog: () => ({ data: [] }) }));

afterEach(() => vi.restoreAllMocks());

const player = (userId: string, fullName: string, joined: boolean, selectable = true) => ({
  userId,
  fullName,
  avatarUrl: null,
  joined,
  selectable,
});

describe('useSessionResultData players (CLIENT-SESSION-75)', () => {
  it('keeps the scoreboard to the joined players, offers the selectable ones and names everyone', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => ({
      data: {
        data: url.endsWith('/players')
          ? [
              player('j2', 'Zed', true),
              player('j1', 'Ann', true),
              player('m2', 'Yen', false),
              player('m1', 'Bo', false),
              player('gone', 'Old', false, false),
            ]
          : [],
      },
    }));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const session = { status: 'ONGOING', scheduledEndAt: null, callerParticipation: null, groupId: 3, sportId: 1 } as unknown as Session;

    const { result } = renderHook(() => useSessionResultData(session, 9), { wrapper });

    await waitFor(() => expect(result.current.playerIds).toEqual(['j2', 'j1']));
    expect(result.current.pickerIds).toEqual(['j2', 'j1', 'm1', 'm2']);
    expect(result.current.names.get('gone')?.name).toBe('Old');
  });
});
