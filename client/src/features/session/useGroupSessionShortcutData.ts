import { NEXT_SESSION_STATUSES, SHORTCUT_STATUSES } from './groupSessionStatuses';
import { useGroupSessionsLater } from './hooks/useGroupSessionsLater';
import { useGroupSessionsToday } from './hooks/useGroupSessionsToday';

/**
 * CLIENT-GROUP-SESSION-1, moved to one call by CLIENT-GROUP-SESSION-2: the data of the group Posts tab's "Today's session"
 * shortcut. The sessions of `GET /sessions/group/{groupId}/today` (SESSION-GROUP-12) that are `ONGOING`, `SCHEDULED` or
 * `PREPARING`, in the server's order (ONGOING, SCHEDULED, PREPARING, then start). The server decides what "today" is, in the
 * viewer's zone, and a session that started yesterday and ends today or tomorrow counts; `COMPLETED` and `CANCELLED` sessions are
 * never listed (the session writes invalidate the query, so a session leaves the list when it ends or is cancelled). One page
 * (the server's 50): a group has a handful of sessions a day.
 *
 * When nothing is on today (the call succeeded with no session), the shortcut shows the group's **next session** instead (owner,
 * 2026-12-07): the first `PREPARING` or `SCHEDULED` session of `/later` (from tomorrow on, soonest first). `isNext` is true then, so
 * the title says "Next session"; with no next session either, `sessions` is empty and the shortcut keeps its "No session today" line.
 *
 * `isError` is true when a call failed; the shortcut then shows its retry line and keeps the "+" usable.
 */
export function useGroupSessionShortcutData(groupId: number | undefined, enabled: boolean) {
  const today = useGroupSessionsToday(groupId, SHORTCUT_STATUSES, enabled);
  const isTodayEmpty = today.isSuccess && today.data.length === 0;
  const later = useGroupSessionsLater(groupId, NEXT_SESSION_STATUSES, enabled && isTodayEmpty);
  const next = isTodayEmpty ? later.data?.pages[0]?.content[0] : undefined;
  return {
    sessions: next !== undefined ? [next] : (today.data ?? []),
    isNext: next !== undefined,
    isLoading: today.isLoading || (isTodayEmpty && later.isLoading),
    isError: today.isError || (isTodayEmpty && later.isError),
    retry: () => {
      void today.refetch();
      if (isTodayEmpty) void later.refetch();
    },
  };
}
