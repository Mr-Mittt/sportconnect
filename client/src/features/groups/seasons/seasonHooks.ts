import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { feedKeys } from '@/features/feed/queryKeys';
import type { PageResponse } from '@/features/feed/types';
import type { ApiResponse } from '@/shared/types/api';
import { fittingSeasonKeys, seasonKeys } from './seasonKeys';
import type {
  CreateSeasonPayload,
  FittingSeason,
  Season,
  SeasonDefaults,
  SeasonLinksPayload,
  SeasonSession,
  SeasonStatus,
  UpdateSeasonPayload,
} from './types';

/** How many seasons one page holds (the server's default). */
export const SEASONS_PAGE_SIZE = 20;
/** How many sessions of a season one page holds (SESSION-92: the server's default). */
export const SEASON_SESSIONS_PAGE_SIZE = 20;

/**
 * CLIENT-SESSION-43 (SESSION-55): a group's seasons, `GET /api/sessions/group/{groupId}/seasons?status=&page=&size=` (any member), newest start first, as an
 * infinite query. `statuses` is a repeatable filter (empty: every status). A non-member is 403 `SESSION_GROUP_MEMBER_REQUIRED`, a missing group 404
 * `GROUP_NOT_FOUND`; neither is retried (the tab shows the coded line).
 */
export function useSeasons(
  groupId: number | undefined,
  statuses: readonly SeasonStatus[],
  enabled: boolean,
) {
  const query = useInfiniteQuery({
    queryKey: seasonKeys.list(groupId ?? -1, statuses),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<PageResponse<Season>>>(
        `/sessions/group/${groupId}/seasons`,
        {
          params: {
            ...(statuses.length > 0 ? { status: [...statuses] } : {}),
            page: pageParam,
            size: SEASONS_PAGE_SIZE,
          },
        },
      );
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.number + 1),
    enabled: enabled && groupId !== undefined,
    retry: false,
  });
  const pages = query.data?.pages ?? [];
  return {
    seasons: pages.flatMap((page) => page.content),
    total: pages[0]?.totalElements ?? 0,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

/** `GET .../seasons/{id}`: one season (with its like state). Kept in the cache the list and the writes refresh. */
export function useSeason(groupId: number | undefined, seasonId: number | null) {
  return useQuery({
    queryKey: seasonKeys.one(groupId ?? -1, seasonId ?? -1),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<Season>>(
        `/sessions/group/${groupId}/seasons/${seasonId}`,
      );
      return response.data.data;
    },
    enabled: groupId !== undefined && seasonId !== null,
    retry: false,
  });
}

/**
 * `GET .../seasons/defaults` (any member): what the create form starts from: the group's stat list and ranking rule (shown read-only with the tip that
 * they come from the group), the group's timezone, today in it, and the longest season. Read when the form opens.
 */
export function useSeasonDefaults(groupId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: seasonKeys.defaults(groupId ?? -1),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<SeasonDefaults>>(
        `/sessions/group/${groupId}/seasons/defaults`,
      );
      return response.data.data;
    },
    enabled: enabled && groupId !== undefined,
    retry: false,
    // today moves: never trust an old answer for the earliest start
    staleTime: 0,
  });
}

function useSeasonWriteSuccess(groupId: number) {
  const queryClient = useQueryClient();
  // every write changes the lists and the season, and writes a system post in the group feed
  return () => {
    void queryClient.invalidateQueries({ queryKey: seasonKeys.all(groupId) });
    void queryClient.invalidateQueries({ queryKey: feedKeys.groupFeed(groupId) });
  };
}

/** `POST .../seasons` (owner or admin): 201 with the season. The group is told in its feed (`GROUP_SEASON_CREATED`). A failure shows inline in the form. */
export function useCreateSeason(groupId: number) {
  const onSuccess = useSeasonWriteSuccess(groupId);
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async (payload: CreateSeasonPayload) => {
      const response = await apiClient.post<ApiResponse<Season>>(
        `/sessions/group/${groupId}/seasons`,
        payload,
      );
      return response.data.data;
    },
    onSuccess,
  });
}

interface UpdateSeasonVariables {
  seasonId: number;
  payload: UpdateSeasonPayload;
}

/** `PUT .../seasons/{id}` (owner or admin, only a `SCHEDULED` season that has not started). */
export function useUpdateSeason(groupId: number) {
  const onSuccess = useSeasonWriteSuccess(groupId);
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ seasonId, payload }: UpdateSeasonVariables) => {
      const response = await apiClient.put<ApiResponse<Season>>(
        `/sessions/group/${groupId}/seasons/${seasonId}`,
        payload,
      );
      return response.data.data;
    },
    onSuccess,
  });
}

/** `POST .../seasons/{id}/cancel` (owner or admin, from `SCHEDULED` or `ONGOING`): the season stops counting and stays readable. */
export function useCancelSeason(groupId: number) {
  const onSuccess = useSeasonWriteSuccess(groupId);
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async (seasonId: number) => {
      const response = await apiClient.post<ApiResponse<Season>>(
        `/sessions/group/${groupId}/seasons/${seasonId}/cancel`,
      );
      return response.data.data;
    },
    onSuccess,
  });
}

/**
 * CLIENT-SESSION-67 (SESSION-92): the sessions in a season, `GET .../seasons/{id}/sessions?page=&size=` (any member), newest start first, as an infinite query
 * ("Load more"). MANUAL: the linked sessions; AUTO: the group's sessions ending inside its dates except the ones taken out. Not retried (the section shows the line).
 */
export function useSeasonSessions(
  groupId: number | undefined,
  seasonId: number | null,
  enabled: boolean,
) {
  const query = useInfiniteQuery({
    queryKey: seasonKeys.sessions(groupId ?? -1, seasonId ?? -1),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<PageResponse<SeasonSession>>>(
        `/sessions/group/${groupId}/seasons/${seasonId}/sessions`,
        { params: { page: pageParam, size: SEASON_SESSIONS_PAGE_SIZE } },
      );
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.number + 1),
    enabled: enabled && groupId !== undefined && seasonId !== null,
    retry: false,
  });
  const pages = query.data?.pages ?? [];
  return {
    sessions: pages.flatMap((page) => page.content),
    total: pages[0]?.totalElements ?? 0,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

/**
 * CLIENT-SESSION-67 (SESSION-91, SESSION-92): the season a session fits, `GET /api/sessions/{id}/seasons/fitting` (any member of the session's group; a
 * session with no group, a cancelled one or a draft answers an empty list). `enabled` should be false for a standalone session and for a viewer who is not a
 * member (the server answers 403 for them). A season change refreshes it (see `useUpdateSeasonLinks`).
 */
export function useFittingSeasons(sessionId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: fittingSeasonKeys.one(sessionId ?? -1),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<FittingSeason[]>>(
        `/sessions/${sessionId}/seasons/fitting`,
      );
      return response.data.data;
    },
    enabled: enabled && sessionId !== undefined,
    retry: false,
  });
}

interface UpdateSeasonLinksVariables {
  seasonId: number;
  payload: SeasonLinksPayload;
}

/**
 * CLIENT-SESSION-67 (SESSION-91, SESSION-92): `PUT .../seasons/{id}/sessions` `{add, remove}` (owner or admin; at most 20 ids in each list; a season that is
 * scheduled, ongoing or completed). Taking a session out removes its games from the season's numbers at once; adding it back counts it again. A write
 * refreshes the season, its sessions and every fitting read. The server answers the first page of the season's sessions; the cache refetches it instead.
 * A failure shows inline.
 */
export function useUpdateSeasonLinks(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ seasonId, payload }: UpdateSeasonLinksVariables) => {
      const response = await apiClient.put<ApiResponse<PageResponse<SeasonSession>>>(
        `/sessions/group/${groupId}/seasons/${seasonId}/sessions`,
        payload,
      );
      return response.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: seasonKeys.all(groupId) });
      void queryClient.invalidateQueries({ queryKey: fittingSeasonKeys.all() });
    },
  });
}

/**
 * CLIENT-SESSION-67 (SESSION-55): `POST .../seasons/{id}/finalise` (owner or admin, a `COMPLETED` season; 409 `SESSION_SEASON_NOT_FINALISABLE` otherwise): counts the
 * sessions the engine has not counted yet and freezes the season. The group is told in its feed (`GROUP_SEASON_FINALISED`). A failure shows inline.
 */
export function useFinaliseSeason(groupId: number) {
  const onSuccess = useSeasonWriteSuccess(groupId);
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async (seasonId: number) => {
      const response = await apiClient.post<ApiResponse<Season>>(
        `/sessions/group/${groupId}/seasons/${seasonId}/finalise`,
      );
      return response.data.data;
    },
    onSuccess,
  });
}
