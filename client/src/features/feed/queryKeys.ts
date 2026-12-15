import type { SuggestedGroupsFilters } from './types';

// Single source of truth for this feature's TanStack Query keys. Mutations
// invalidate via `feedKeys.all` (blunt but simple) rather than enumerating
// every specific key they might affect — FEED-1 layers true optimistic
// updates with targeted cache writes on top of this where it matters
// (e.g. the like/unlike flip), this file only needs to get every mounted
// feed-related query to refetch.
export const feedKeys = {
  all: ['feed'] as const,
  /** Every personal-feed query, whatever its sport (FEED-15: the Home pill is part of the key). */
  personalFeeds: () => [...feedKeys.all, 'personal'] as const,
  /** The caller's feed for one sport, or every sport when `sportId` is null (the Groups page "All" view). */
  /** B9: and the community (a country, or a country and a region) the Home feed adds; none means no community posts at all. */
  personalFeed: (sportId: number | null = null, countryId: number | null = null, regionId: number | null = null) =>
    [...feedKeys.personalFeeds(), sportId ?? 'all', countryId ?? 'none', regionId ?? 'none'] as const,
  groupFeed: (groupId: number) => [...feedKeys.all, 'group', groupId] as const,
  hashtagPosts: (tag: string) => [...feedKeys.all, 'hashtag', tag] as const,
  broadcasts: () => [...feedKeys.all, 'broadcasts'] as const,
  /** Every user-groups list (each carries the groups' picture URLs); a picture change refreshes them all. */
  userGroupsAll: () => [...feedKeys.all, 'user-groups'] as const,
  userGroups: (userId: string) => [...feedKeys.all, 'user-groups', userId] as const,
  comments: (postId: string) => [...feedKeys.all, 'comments', postId] as const,
  post: (postId: string) => [...feedKeys.all, 'post', postId] as const,
  /** B26: "Groups you may want to join" and the Join Group dialog's search: one key per filter set, under `all`, so a join request (which invalidates `feedKeys.all`) refreshes every list. */
  suggestedGroups: (filters: SuggestedGroupsFilters) =>
    [...feedKeys.all, 'suggested-groups', filters.keyword ?? '', filters.sportIds ?? 'any', filters.countryId ?? 'any', filters.regionId ?? 'any'] as const,
  joinRequests: (userId: string) => [...feedKeys.all, 'join-requests', userId] as const,
  groupSettings: (groupId: number) => [...feedKeys.all, 'group-settings', groupId] as const,
  groupInfo: (groupId: number) => [...feedKeys.all, 'group-info', groupId] as const,
  groupMembers: (groupId: number) => [...feedKeys.all, 'group-members', groupId] as const,
  /** CLIENT-GROUP-SESSION-3: the same members, paged (the group Share dialog); under `groupMembers`, so a member change that invalidates that key refreshes this too. */
  groupMembersPages: (groupId: number) => [...feedKeys.groupMembers(groupId), 'pages'] as const,
  /** CLIENT-GL-50 part 2: `GET /groups/{id}/members/search?q=` (B23); a `null` query is the idle search. */
  groupMemberSearch: (groupId: number, query: string | null) =>
    [...feedKeys.all, 'group-member-search', groupId, query] as const,
  groupJoinRequests: (groupId: number) => [...feedKeys.all, 'group-join-requests', groupId] as const,
  sentInvitations: (groupId: number) => [...feedKeys.all, 'sent-invitations', groupId] as const,
  // GRP-7: the owner/admin's pending_owner approval queue for a group.
  groupInvitations: (groupId: number) => [...feedKeys.all, 'group-invitations', groupId] as const,
  // GRP-7: the invitee's own pending_user invitations across every group.
  userPendingInvitations: (userId: string) =>
    [...feedKeys.all, 'user-pending-invitations', userId] as const,
};
