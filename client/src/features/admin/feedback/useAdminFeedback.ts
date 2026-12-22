import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import { adminKeys } from '../queryKeys';
import { ADMIN_FEEDBACK_PAGE_SIZE, type AdminFeedbackPage } from './types';

/**
 * CLIENT-FEEDBACK-2: one page of all feedback, newest first (`GET /api/admin/feedback?page=&size=20`, ADMIN only). `page` is
 * 0-based like the server. The previous page's rows stay on screen while the next one loads (`isFetching` says so), so paging
 * never flashes the loading state.
 */
export function useAdminFeedback(page: number): {
  data: AdminFeedbackPage | undefined;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  refetch: () => void;
} {
  const query = useQuery({
    queryKey: adminKeys.feedback(page),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<AdminFeedbackPage>>('/admin/feedback', {
        params: { page, size: ADMIN_FEEDBACK_PAGE_SIZE },
      });
      return response.data.data;
    },
    placeholderData: keepPreviousData,
  });
  return {
    data: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    isFetching: query.isFetching,
    refetch: () => void query.refetch(),
  };
}
