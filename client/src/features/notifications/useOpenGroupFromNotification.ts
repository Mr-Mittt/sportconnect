import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useGroupsPageStore } from '@/app/groupsPageStore';
import { fetchUserGroups } from '@/features/feed/hooks/useUserGroups';
import { feedKeys } from '@/features/feed/queryKeys';
import type { GroupTabKey } from '@/features/groups/components/GroupTabs';

/** How long a cached user-groups list is trusted before a click asks the server again. */
const GROUPS_FRESH_MS = 60_000;

/**
 * CLIENT-GROUP-FUND-3: what a click on a `GROUP` notification does. `/groups` has no group in its URL, so the click writes the Groups page's own
 * state (`selectGroup`, then the tab) and navigates there. A notification carries only the group id, and the page's sport pill filters the
 * list, so the group's sport comes from the user's own groups list (the recipient is a member; the list is usually cached already, one request
 * when it is not). The group is not in the list (left, deleted) or the list cannot be read: the click still lands on `/groups` on the "All"
 * view, rather than doing nothing. `groupId` null (CLIENT-GROUP-NOTIF-1) goes straight there.
 */
export function useOpenGroupFromNotification(currentUserId: string | undefined) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const selectGroup = useGroupsPageStore((state) => state.selectGroup);
  const setActiveGroupTab = useGroupsPageStore((state) => state.setActiveGroupTab);

  return async (groupId: number | null, tab: GroupTabKey) => {
    // CLIENT-GROUP-NOTIF-1: no group (an invitation addressed to the user, a declined request): the "All" view, where the user's invitations are.
    if (groupId === null) {
      selectGroup(null);
      navigate('/groups');
      return;
    }
    let sportId: number | null = null;
    if (currentUserId !== undefined) {
      try {
        const groups = await queryClient.fetchQuery({
          queryKey: feedKeys.userGroups(currentUserId),
          queryFn: () => fetchUserGroups(currentUserId),
          staleTime: GROUPS_FRESH_MS,
        });
        sportId = groups.content.find((group) => group.id === groupId)?.sportId ?? null;
      } catch {
        sportId = null;
      }
    }
    if (sportId !== null) {
      selectGroup(groupId, sportId);
      setActiveGroupTab(tab);
    } else {
      // The group is not in the user's list (left, deleted): the "All" view, never the group the user happened to have open before.
      selectGroup(null);
    }
    navigate('/groups');
  };
}
