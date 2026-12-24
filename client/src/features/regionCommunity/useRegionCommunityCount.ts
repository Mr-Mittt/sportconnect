import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import type { SportRegionCountResponse } from './types';

export const regionCommunityKeys = {
  count: (sportId: number | null, regionId: number | null) => ['regionCommunity', 'count', sportId, regionId] as const,
};

/**
 * SPORT-20: `GET /api/sports/profiles/region-count` (A26) — how many sport profiles exist for a sport in a region.
 * Read live: `staleTime: 0`, so every mount and every sport change asks again; no polling. Disabled until both ids
 * are known. No retry: the line is optional, a failure just hides it.
 */
export function useRegionCommunityCount(sportId: number | null, regionId: number | null): {
  data: number | undefined;
  isLoading: boolean;
  isError: boolean;
} {
  const query = useQuery({
    queryKey: regionCommunityKeys.count(sportId, regionId),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<SportRegionCountResponse>>('/sports/profiles/region-count', {
        params: { sportId, regionId },
      });
      return response.data.data.count;
    },
    enabled: sportId !== null && regionId !== null,
    staleTime: 0,
    retry: false,
  });
  return { data: query.data, isLoading: query.isLoading, isError: query.isError };
}
