import { vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import type { GroupMemberStatisticsResponse } from '@/shared/types/groupStatistics';
import type {
  HeadToHeadOpponentsResponse,
  HeadToHeadPairsResponse,
} from '@/shared/types/headToHead';
import { opponentsPage, pairsPage } from './headToHeadTestData';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

/**
 * Routes `apiClient.get` by URL for the member detail and its head-to-head section (CLIENT-SESSION-56: the detail makes more than one call, so a test
 * can no longer answer every call with one response). A call without an answer fails loudly, so a test never reads a response meant for another
 * endpoint. A function answer receives the request's `params` (to serve pages).
 */
export function mockMemberDetailApi(routes: {
  member: GroupMemberStatisticsResponse | (() => never);
  opponents?:
    | HeadToHeadOpponentsResponse
    | ((params: Record<string, unknown>) => HeadToHeadOpponentsResponse);
  pairs?:
    | HeadToHeadPairsResponse
    | ((partnerId: string, params: Record<string, unknown>) => HeadToHeadPairsResponse);
}) {
  return vi
    .spyOn(apiClient, 'get')
    .mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
      const params = config?.params ?? {};
      const pairsMatch = /\/h2h\/members\/[^/]+\/partners\/([^/]+)\/pairs$/.exec(url);
      if (pairsMatch) {
        const answer = routes.pairs ?? pairsPage([]);
        return ok(typeof answer === 'function' ? answer(pairsMatch[1], params) : answer);
      }
      if (/\/h2h\/members\/[^/]+\/opponents$/.test(url)) {
        const answer = routes.opponents ?? opponentsPage([]);
        return ok(typeof answer === 'function' ? answer(params) : answer);
      }
      if (/\/stats\/members\/[^/]+$/.test(url)) {
        if (typeof routes.member === 'function') return routes.member();
        return ok(routes.member);
      }
      throw new Error(`No mock for GET ${url}`);
    });
}
