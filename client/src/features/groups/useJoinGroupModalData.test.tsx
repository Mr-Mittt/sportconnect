import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosResponse } from 'axios';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import type { JoinRequest, PageResponse, SuggestedGroup } from '@/features/feed/types';
import { useSportCatalogStore } from '@/shared/lib/sportCatalogStore';
import { useJoinGroupModalData } from './useJoinGroupModalData';

function suggestedGroup(overrides: Partial<SuggestedGroup>): SuggestedGroup {
  return { id: 1, sportId: 5, groupName: 'Riverside Ballers', avatarUrl: null, memberCount: 12, countryId: 1, regionId: 101, broadcastContent: null, ...overrides };
}

function joinRequest(overrides: Partial<JoinRequest>): JoinRequest {
  return {
    id: 1,
    groupId: 1,
    groupName: 'Riverside Ballers',
    userId: 'user-1',
    userFullName: 'Jordan Lee',
    userAvatarUrl: null,
    status: 'pending',
    message: null,
    reviewedBy: null,
    reviewedByFullName: null,
    reviewedAt: null,
    createdAt: '2026-07-15T00:00:00Z',
    updatedAt: '2026-07-15T00:00:00Z',
    ...overrides,
  };
}

function page<T>(content: T[]): PageResponse<T> {
  return { content, totalPages: 1, totalElements: content.length, number: 0, size: 10, first: true, last: true, numberOfElements: content.length, empty: content.length === 0 };
}


function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const apiResponse = <T,>(data: T) => ({ data: { success: true, message: '', data, timestamp: '' } });

/** `/users/me` answers the user's own place; `/groups/suggested` the given groups. */
function mockApi(options: { place?: { countryId: number | null; regionId: number | null }; groups?: SuggestedGroup[]; profileFails?: boolean } = {}) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/users/me') {
      if (options.profileFails) throw new Error('profile failed');
      return apiResponse({ id: 'user-1', ...(options.place ?? { countryId: null, regionId: null }) });
    }
    if (url === '/groups/suggested') return apiResponse(page(options.groups ?? []));
    throw new Error(`unexpected GET ${url}`);
  });
}

function suggestedCalls(spy: ReturnType<typeof mockApi>) {
  return spy.mock.calls.filter((call) => call[0] === '/groups/suggested');
}

describe('useJoinGroupModalData', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setSession(
      { id: 'user-1', email: 'jordan@example.com', firstName: 'Jordan', lastName: 'Lee', username: 'jordanlee', phoneNumber: null, avatarUrl: null, roles: ['ROLE_USER'] },
      'access-token',
    );
    useSportCatalogStore.setState({
      sports: [],
      byKey: new Map([
        ['football', { id: 5, key: 'football', name: 'Football', iconUrl: null }],
        ['tennis', { id: 2, key: 'tennis', name: 'Tennis', iconUrl: null }],
      ]),
      byId: new Map(),
    } as never);
  });

  it('does not ask for any suggestions while closed', async () => {
    const spy = mockApi();
    const { result } = renderHook(() => useJoinGroupModalData(null, false), { wrapper });
    await waitFor(() => expect(spy).toHaveBeenCalledWith('/users/me')); // the profile is shared page data, read either way
    expect(suggestedCalls(spy)).toHaveLength(0);
    expect(result.current.suggestions.isLoading).toBe(false);
  });

  it('opens on the suggestions: the first request has no keyword and the seeded sports and place, never an unfiltered one', async () => {
    const spy = mockApi({ place: { countryId: 1, regionId: 101 }, groups: [suggestedGroup({})] });
    const { result } = renderHook(() => useJoinGroupModalData('tennis', true), { wrapper });

    expect(result.current.suggestions.isLoading).toBe(true);
    await waitFor(() => expect(result.current.suggestions.groups).toHaveLength(1));
    expect(suggestedCalls(spy)).toEqual([['/groups/suggested', { params: { sportIds: [2], countryId: 1, regionId: 101, page: 0, size: 10 } }]]);
  });

  it("seeds the place from the user's own profile, and no sport (every sport) when none is locked", async () => {
    mockApi({ place: { countryId: 1, regionId: 101 } });
    const { result } = renderHook(() => useJoinGroupModalData(null, true), { wrapper });
    await waitFor(() => expect(result.current.place).toEqual({ countryId: 1, regionId: 101 }));
    expect(result.current.sport).toBeNull();
  });

  it('seeds the locked sport when the page has an active sport tab', async () => {
    mockApi();
    const { result } = renderHook(() => useJoinGroupModalData('tennis', true), { wrapper });
    await waitFor(() => expect(result.current.sport).toBe('tennis'));
  });

  it('a profile without a place, or a profile that failed to load, gives an empty place filter and the query still runs', async () => {
    const none = mockApi({ place: { countryId: null, regionId: null } });
    const first = renderHook(() => useJoinGroupModalData('tennis', true), { wrapper });
    await waitFor(() => expect(suggestedCalls(none)).toHaveLength(1));
    expect(suggestedCalls(none)[0]![1]).toEqual({ params: { sportIds: [2], page: 0, size: 10 } });
    expect(first.result.current.place).toEqual({ countryId: null, regionId: null });

    vi.restoreAllMocks();
    const failed = mockApi({ profileFails: true });
    renderHook(() => useJoinGroupModalData('tennis', true), { wrapper });
    await waitFor(() => expect(suggestedCalls(failed)).toHaveLength(1));
    expect(suggestedCalls(failed)[0]![1]).toEqual({ params: { sportIds: [2], page: 0, size: 10 } });
  });

  it('changing the place or a sport filters at once; clearing the place widens it', async () => {
    const spy = mockApi({ place: { countryId: 1, regionId: 101 } });
    const { result } = renderHook(() => useJoinGroupModalData('tennis', true), { wrapper });
    await waitFor(() => expect(suggestedCalls(spy)).toHaveLength(1));

    act(() => result.current.setPlace({ countryId: 1, regionId: null }));
    await waitFor(() => expect(suggestedCalls(spy)).toHaveLength(2));
    expect(suggestedCalls(spy)[1]![1]).toEqual({ params: { sportIds: [2], countryId: 1, page: 0, size: 10 } });

    act(() => result.current.setPlace({ countryId: null, regionId: null }));
    await waitFor(() => expect(suggestedCalls(spy)).toHaveLength(3));
    expect(suggestedCalls(spy)[2]![1]).toEqual({ params: { sportIds: [2], page: 0, size: 10 } });

    act(() => result.current.setSport('football'));
    await waitFor(() => expect(suggestedCalls(spy)).toHaveLength(4));
    expect(suggestedCalls(spy)[3]![1]).toEqual({ params: { sportIds: [5], page: 0, size: 10 } });

    act(() => result.current.setSport(null));
    await waitFor(() => expect(suggestedCalls(spy)).toHaveLength(5));
    expect(suggestedCalls(spy)[4]![1]).toEqual({ params: { page: 0, size: 10 } });
  });

  it('submitSearch commits the typed name as the keyword; typing alone does not search', async () => {
    const spy = mockApi();
    const { result } = renderHook(() => useJoinGroupModalData('tennis', true), { wrapper });
    await waitFor(() => expect(suggestedCalls(spy)).toHaveLength(1));

    act(() => result.current.setInputValue('ballers'));
    expect(suggestedCalls(spy)).toHaveLength(1);
    act(() => result.current.submitSearch());

    await waitFor(() => expect(suggestedCalls(spy)).toHaveLength(2));
    expect(suggestedCalls(spy)[1]![1]).toEqual({ params: { keyword: 'ballers', sportIds: [2], page: 0, size: 10 } });
  });

  it('openSearch sets the input and searches at once with the trimmed name (GRP-1); an empty one stays on the suggestions', async () => {
    const spy = mockApi();
    const { result } = renderHook(() => useJoinGroupModalData(null, true), { wrapper });
    await waitFor(() => expect(suggestedCalls(spy)).toHaveLength(1));

    act(() => result.current.openSearch('  Riverside Ballers  '));
    expect(result.current.inputValue).toBe('  Riverside Ballers  ');
    await waitFor(() => expect(suggestedCalls(spy).some((call) => (call[1] as { params: { keyword?: string } }).params.keyword === 'Riverside Ballers')).toBe(true));

    act(() => result.current.openSearch(''));
    expect(result.current.inputValue).toBe('');
  });

  it('requestToJoin calls POST /groups/join-requests with the group name and marks only that group as requesting', async () => {
    mockApi();
    let resolvePost: (value: unknown) => void = () => {};
    const postSpy = vi.spyOn(apiClient, 'post').mockReturnValueOnce(new Promise((resolve) => (resolvePost = resolve)) as never);
    const { result } = renderHook(() => useJoinGroupModalData(null, true), { wrapper });

    act(() => result.current.suggestions.onAskToJoin(suggestedGroup({})));

    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/groups/join-requests', { groupName: 'Riverside Ballers' }));
    await waitFor(() => expect(result.current.suggestions.requestingGroupName).toBe('Riverside Ballers'));
    resolvePost(apiResponse(joinRequest({})));
    await waitFor(() => expect(result.current.suggestions.requestingGroupName).toBeNull());
  });

  it('beforeAskToJoin can take the request over: nothing is sent while it returns true, and the group it is given is the card', async () => {
    mockApi();
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue(apiResponse(joinRequest({})) as never);
    const before = vi.fn((group: { id: number }) => group.id === 7);
    const { result } = renderHook(() => useJoinGroupModalData(null, true, undefined, before), { wrapper });

    act(() => result.current.suggestions.onAskToJoin(suggestedGroup({ id: 7, groupName: 'Needs a sport' })));
    expect(before).toHaveBeenCalledWith(expect.objectContaining({ id: 7, groupName: 'Needs a sport' }));
    expect(postSpy).not.toHaveBeenCalled();

    act(() => result.current.suggestions.onAskToJoin(suggestedGroup({ id: 8, groupName: 'Free to join' })));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/groups/join-requests', { groupName: 'Free to join' }));
    expect(postSpy).toHaveBeenCalledTimes(1);
  });

  function failure(status: number, errorCode?: string) {
    const error = new AxiosError('failed', 'ERR_BAD_REQUEST');
    error.response = { status, data: { success: false, message: 'English prose', errorCode } } as AxiosResponse;
    return error;
  }

  it('hands a coded request failure to onCodedError and keeps the inline line off (CLIENT-ERR-5)', async () => {
    mockApi();
    const coded = failure(409, 'GROUP_MEMBER_CAPACITY_REACHED');
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(coded);
    const onCodedError = vi.fn();

    const { result } = renderHook(() => useJoinGroupModalData(null, true, onCodedError), { wrapper });
    act(() => result.current.suggestions.onAskToJoin(suggestedGroup({})));

    await waitFor(() => expect(onCodedError).toHaveBeenCalledTimes(1));
    expect(onCodedError.mock.calls[0]![0]).toBe(coded);
    expect(result.current.isRequestError).toBe(false);
  });

  it('keeps the inline line, and does not call onCodedError, for an uncoded failure', async () => {
    mockApi();
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(failure(500));
    const onCodedError = vi.fn();

    const { result } = renderHook(() => useJoinGroupModalData(null, true, onCodedError), { wrapper });
    act(() => result.current.suggestions.onAskToJoin(suggestedGroup({})));

    await waitFor(() => expect(result.current.isRequestError).toBe(true));
    expect(onCodedError).not.toHaveBeenCalled();
  });
});
