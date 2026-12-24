import { useQueries } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import type { Location } from '@/shared/types/location';
import { sessionReminderKeys } from './queryKeys';

/**
 * The venue names of the listed reminders, `locationId -> name`. The reminders list carries only `locationId` and there is no batch
 * location read, so this is one `GET /api/locations/{id}` per **distinct** venue, run through TanStack Query (cached, so a venue
 * is read once per session). It is bounded by the 10-reminder cap, which is why it is not an N+1 in the sense the backend rule
 * means. A venue still loading, or one that failed to read, is simply absent from the map (the row shows a neutral placeholder).
 */
export function useReminderVenueNames(locationIds: Array<number | null>): Map<number, string> {
  const distinct = [...new Set(locationIds.filter((id): id is number => id !== null))];
  const results = useQueries({
    queries: distinct.map((locationId) => ({
      queryKey: sessionReminderKeys.venue(locationId),
      queryFn: async () => {
        const response = await apiClient.get<ApiResponse<Location>>(`/locations/${locationId}`);
        return response.data.data;
      },
      staleTime: 5 * 60 * 1000,
    })),
  });
  const names = new Map<number, string>();
  results.forEach((result, index) => {
    const id = distinct[index];
    if (id !== undefined && result.data) names.set(id, result.data.name);
  });
  return names;
}
