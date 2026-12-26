// Typed 1:1 against the real backend DTOs, verified against source
// (modules/social/post-api, modules/social/group-api) — not the AUTH/FEED
// epic doc's illustrative sketch, which predates a few corrections (see
// FEED-0's implementation summary).
//
// Id types mirror the backend's id strategy:
// - A post id (`Post.id`, `Comment.postId`, and the `postId` of a season) is a
//   Snowflake id since post-impl C11 (FEED-14), above JS's
//   Number.MAX_SAFE_INTEGER, so it is a `string` on the wire and here. Never
//   convert it to a number: the last digits would be lost. Compare ids with
//   `===`; to order them use `BigInt` (FEED-15 does).
// - Comment/Group/GroupMember/Hashtag still use a Postgres `BIGSERIAL` id, so
//   `number` is correct for them; their own migrations are post-impl C13 and
//   group-impl A1 (each with its own client change).
import type { ApiResponse } from '@/shared/types/api';

/** `SESSION_ANNOUNCEMENT` (SESSION-100, CLIENT-SESSION-78): a server-written post announcing a public session in the Home feed's community branch, with `systemCode` `SESSION_ANNOUNCED` and `systemParams` `{ sessionId, title }`; never editable or deletable, rendered by `SessionAnnouncementCard`. `GROUP_SYSTEM` (B9, B28): a server-written group post (a member joined, a session or season announcement), shown in the group's Posts tab. `SEASON_POST` (SESSION-55) anchors a season's thread: it is in no feed (a feed never receives one) and is never shown as a post; mirrored so an unknown value cannot slip through. */
export type PostType = 'USER_FEED' | 'GROUP_POST' | 'GROUP_BROADCAST' | 'GROUP_SYSTEM' | 'SEASON_POST' | 'SESSION_ANNOUNCEMENT';

// Swagger docs this as exactly these 3 values (CreatePostRequest.visibility);
// the backend field itself is a plain String, not a Java enum.
export type PostVisibility = 'public' | 'friends' | 'private';

export interface PostMedia {
  id: number;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  thumbnailUrl: string | null;
  displayOrder: number;
}

// Recursive to match CommentResponse.replies — one level of nesting in
// practice (a reply to a reply is not rejected server-side, per post-impl's
// A4), but the type itself doesn't enforce a depth limit.
/**
 * `USER` is an ordinary comment someone typed. `SESSION_SYSTEM` is a
 * server-generated entry written into a session's thread by SESSION-21 (a
 * participant joined/left, the session started) — authored by the session
 * creator server-side, but never written by them, so it must not render as
 * that person speaking. It cannot be liked, replied to, or deleted.
 */
export type CommentType = 'USER' | 'SESSION_SYSTEM';

export interface Comment {
  id: number;
  postId: string;
  commentType: CommentType;
  userId: string;
  userFullName: string;
  userAvatarUrl: string | null;
  content: string;
  // SESSION-GL-63: a server-written entry carries a code and params the client turns into en/vi text
  // (`systemEntryText`); `content` is the English fallback. Absent on a user's comment and on old rows.
  systemCode?: string | null;
  systemParams?: Record<string, string> | null;
  parentCommentId: number | null;
  likeCount: number;
  replyCount: number;
  isLikedByCurrentUser: boolean;
  replies: Comment[];
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export interface Post {
  /** A Snowflake id, a string (see the note at the top of this file). */
  id: string;
  userId: string;
  // Nullable, verified against a live backend (2026-07-13): PostServiceImpl
  // .mapToResponse() never populated userFullName or shareCount — no builder
  // call for either, confirmed by reading the mapper directly. Unlike
  // CommentResponse (which DOES resolve userFullName correctly via a working
  // lookup), this was Post-specific. Fixed by backend ticket A9:
  // modules/social/post-impl/docs/BACKLOG_MVP.md.
  userFullName: string | null;
  userAvatarUrl: string | null;
  postType: PostType;
  groupId: number | null;
  content: string;
  // SESSION-GL-63: see Comment.systemCode (the group welcome post).
  systemCode?: string | null;
  systemParams?: Record<string, string> | null;
  latitude: number | null;
  longitude: number | null;
  locationName: string | null;
  // A12: sportId is intentionally the only sport reference on the wire —
  // sports are static reference data, resolved client-side via
  // sportKeyForId()/useSportCatalog() instead of a backend-joined name (same
  // precedent as GroupInvitation.sportId below). PostResponse.sportName was
  // removed server-side because nothing here ever read it.
  sportId: number | null;
  /** B9: the country / region (reference ids) a public sport-tagged post is aimed at; null/absent when it is aimed at none. */
  targetCountryId?: number | null;
  targetRegionId?: number | null;
  visibility: PostVisibility;
  media: PostMedia[];
  // Does NOT include a leading '#' — verified against a live backend
  // (2026-07-13): HashtagServiceImpl's extraction regex `#(\w+)` captures
  // group 1 only, stripping the '#'. This differs from HF-0/HF-3/HF-5's
  // mock-data convention (mock hashtags DO include '#') — a mapping/prefix
  // step is needed wherever FEED-1/FEED-6 bridge real data into those
  // existing mock-convention-based components.
  hashtags: string[];
  previewComments: Comment[];
  likeCount: number;
  commentCount: number;
  // Nullable — see userFullName's note, same never-populated bug.
  shareCount: number | null;
  isLikedByCurrentUser: boolean;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  broadcastEndTime: string | null; // ISO timestamp, GROUP_BROADCAST only
}

export interface Hashtag {
  id: number;
  // Does NOT include a leading '#' — same verified behavior as Post.hashtags
  // above (both come from the same extraction/storage path).
  tag: string;
  usageCount: number;
}

// Minimal per-group projection Feed/PostCard need for a GROUP_POST/
// GROUP_BROADCAST's "username > groupname" link: the display name, plus
// sportId so clicking it can switch the Groups page to that group's sport
// before selecting it (a group is 1:1 with exactly one sport).
export interface GroupRef {
  groupName: string;
  sportId: number;
}

// pinnedPosts is only populated by GET /api/groups/{groupId} (getGroup) —
// null on every other endpoint that returns a GroupResponse (e.g. the
// user-groups list this feature's useUserGroups() hook calls).
export interface Group {
  id: number;
  sportId: number;
  groupName: string;
  description: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  isPrivate: boolean;
  isActive: boolean;
  createdBy: string;
  createdByFullName: string;
  memberCount: number;
  currentUserRole: string | null;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  pinnedPosts: Post[] | null;
  /** B25 / CLIENT-GROUP-GEO-1: the group's country and region (reference ids, always set) and its timezone (the region's, else the country's; `null` when the reference data has none). */
  countryId: number;
  regionId: number;
  timezone: string | null;
}

export interface GroupMember {
  id: number;
  groupId: number;
  userId: string;
  userFullName: string;
  userAvatarUrl: string | null;
  roleId: number;
  roleName: string;
  roleLevel: number;
  joinedAt: string; // ISO timestamp
}

// GroupSearchResponse (GET /api/groups/public) — a lighter projection than
// Group/GroupResponse, purpose-built for browsing/searching public groups
// before joining. isMember lets the UI skip a "Request to join" action for
// a group the user already belongs to.
export interface GroupSearchResult {
  id: number;
  sportId: number;
  groupName: string;
  description: string | null;
  avatarUrl: string | null;
  memberCount: number;
  createdByFullName: string;
  isMember: boolean;
}

/**
 * B26: one card of GET /api/groups/suggested (SuggestedGroupResponse): a public group the caller is not in, as the "Groups you may want
 * to join" section and the Join Group dialog list it. The place is ids (the client resolves the names); `broadcastContent` is the text of the
 * group's newest active broadcast, null when it has none.
 */
export interface SuggestedGroup {
  id: number;
  sportId: number;
  groupName: string;
  avatarUrl: string | null;
  memberCount: number;
  countryId: number;
  regionId: number;
  broadcastContent: string | null;
}

/**
 * The filters of GET /api/groups/suggested: all optional. `keyword` is a part of the group name; `sportIds` the sports (none = every sport); the
 * place is `regionId`, else `countryId` (the server takes the narrower and never widens it, and never defaults it from the caller: the client
 * sends the user's own place, or what the user picked).
 */
export interface SuggestedGroupsFilters {
  keyword?: string;
  sportIds?: number[];
  countryId?: number | null;
  regionId?: number | null;
}

// JoinRequestResponse. status is a plain string on the wire (verified
// against GroupServiceImpl), not a Java enum — exactly these 3 lowercase
// literals.
export type JoinRequestStatus = 'pending' | 'accepted' | 'declined';

export interface JoinRequest {
  id: number;
  groupId: number;
  groupName: string;
  userId: string;
  userFullName: string;
  userAvatarUrl: string | null;
  status: JoinRequestStatus;
  message: string | null;
  reviewedBy: string | null;
  reviewedByFullName: string | null;
  reviewedAt: string | null; // ISO timestamp
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

// GroupInvitationResponse. status is a plain string on the wire (verified
// against GroupServiceImpl) — 5 literals: the two in-flight ones GRP-3 shows
// (pending_owner: awaiting owner/admin approval; pending_user: approved,
// awaiting the invitee) plus 3 terminal ones no in-scope endpoint returns
// today (getMemberSentInvitations only ever returns the two pending ones).
export type InvitationStatus =
  | 'pending_owner'
  | 'pending_user'
  | 'accepted'
  | 'declined_by_owner'
  | 'declined_by_user';

export interface GroupInvitation {
  id: number;
  groupId: number;
  groupName: string;
  // GRP-8/B15: the group's own sportId — lets the invitee-facing accept flow
  // switch straight to the right sport pill and offer to add the sport
  // profile, without a second round trip. No sportName on the wire (B15
  // decision: sports are static reference data, resolved client-side via
  // sportKeyForId + SPORT_PROFILE_CONFIG instead of a backend join).
  sportId: number;
  inviterId: string;
  inviterFullName: string;
  // GRP-8/B14: every member who has invited this invitee to this group,
  // oldest-first — a singleton array containing just inviterFullName in the
  // common single-inviter case. inviterFullName/inviterId are kept unchanged
  // (still "who originally created this row") for the call sites that don't
  // need the full list.
  inviterFullNames: string[];
  inviteeId: string;
  inviteeFullName: string;
  status: InvitationStatus;
  reviewedBy: string | null;
  reviewedAt: string | null; // ISO timestamp
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

// CreateInvitationRequest — inviteeId is the only field (@NotNull).
export interface CreateInvitationPayload {
  inviteeId: string;
}

// CreateGroupRequest. sportId/groupName are the only server-required
// fields (@NotNull/@NotBlank) — isPrivate has no required-validation
// annotation but is still sent explicitly (defaults to false client-side)
// since the DTO gives no visible server-default guarantee.
export interface CreateGroupPayload {
  sportId: number;
  groupName: string;
  description?: string;
  isPrivate: boolean;
  /** CLIENT-GROUP-GEO-1: the create form always sends both (the server accepts both or neither). */
  countryId: number;
  regionId: number;
}

// UpdateGroupRequest — partial update, only non-null fields are applied
// server-side (GroupController.updateGroup's own @Operation description).
// Owner or admin only; GRP-1 only ever sent `isPrivate` — this is the field
// this payload is still used for (GroupsPage's Privacy toggle,
// immediate-apply). `rules`/`schedule` are kept here for backend back-compat
// only (same reasoning as A10 keeping a legacy `sportId` param) — GRP-9
// moved the client's actual rules/schedule writes to
// UpdateGroupGeneralDataPayload/PUT .../generalData below; don't send
// rules/schedule through this payload for new code.
export interface UpdateGroupPayload {
  groupName?: string;
  description?: string;
  // No avatarUrl / coverUrl (CLIENT-MEDIA-2, B35): a group's pictures are set from an uploaded picture through
  // PUT/DELETE /api/groups/{groupId}/avatar|cover; the server refuses any URL here (MEDIA_RAW_URL_NOT_ALLOWED).
  isPrivate?: boolean;
  rules?: string;
  schedule?: string;
  /** CLIENT-GROUP-GEO-1 (B25): send both or neither; a region of another country is `REGION_UNKNOWN`. */
  countryId?: number;
  regionId?: number;
}

/** CLIENT-MEDIA-2: which of a group's two pictures; the path segment of `PUT|DELETE /api/groups/{groupId}/avatar|cover` (B35). */
export type GroupPictureKind = 'avatar' | 'cover';

// UpdateGroupGeneralDataRequest (PUT /api/groups/{groupId}/generalData, B19)
// — owner or admin only, partial update. GRP-9's dedicated write path for
// the fields GroupInfo (below) reads back; isPrivate deliberately excluded
// (stays on UpdateGroupPayload/PUT /{groupId} as its own immediate-apply
// toggle). Settings tab's General section only sends rules/schedule today —
// the other fields exist for future UI, same "grow the DTO, not the
// endpoint" reasoning the user asked for when this ticket was scoped.
export interface UpdateGroupGeneralDataPayload {
  groupName?: string;
  description?: string;
  // No avatarUrl / coverUrl either (CLIENT-MEDIA-2, B35): see UpdateGroupPayload.
  rules?: string;
  schedule?: string;
}

// GroupGeneralDataResponse (GET/PUT /api/groups/{groupId}/generalData) — the
// "general data" projection of Group. GroupResponse itself never returns
// these fields, this is the only response shape that does, hence a
// dedicated query hook (useGroupGeneralData) rather than reusing Group.
// (There's also a legacy GET /{groupId}/info returning a near-identical
// GroupInfoResponse shape — kept unchanged server-side for a different
// future purpose, not used by this client.) Privacy-gated server-side, same
// shape as GET /{groupId}: a non-member of a private group (including an
// anonymous caller) gets a stub — only groupId/groupName/isPrivate
// populated, every other field null — rather than a 403/404; a public
// group, or any member of a private one, gets every field populated.
export interface GroupInfo {
  groupId: number;
  groupName: string;
  isPrivate: boolean;
  description: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  rules: string | null;
  schedule: string | null;
  updatedAt: string | null; // ISO timestamp, null on the private-non-member stub
}

// GroupSettingsResponse (GET/PUT /api/groups/{groupId}/settings). B7 replaced
// a manually-set maxMembers with a fixed group-type tier system — the real
// DTO still carries a resolved `maxMembers` number, but GRP-2 deliberately
// doesn't display it (no UI to change it yet — that's B10, not built), so
// it's intentionally omitted here rather than modeled and left unused.
export interface GroupSettings {
  id: number;
  groupId: number;
  allowMemberPosts: boolean;
  requirePostApproval: boolean;
  allowMemberInvites: boolean;
  groupTypeName: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

// UpdateGroupSettingsRequest — owner-only (stricter than UpdateGroupPayload's
// owner+admin), partial update. maxMembers was removed server-side by B7 —
// never send it.
export interface UpdateGroupSettingsPayload {
  allowMemberPosts?: boolean;
  requirePostApproval?: boolean;
  allowMemberInvites?: boolean;
}

// CreateJoinRequestRequest — looked up by group NAME server-side
// (GroupServiceImpl.findByGroupName), not id; there is no groupId field on
// this request at all.
export interface JoinRequestPayload {
  groupName: string;
  message?: string;
}

// CreateGroupRequest.groupName's real server-side @Size(3, 100).
export const MIN_GROUP_NAME_LENGTH = 3;
export const MAX_GROUP_NAME_LENGTH = 100;

// CreateGroupRequest.description's real server-side @Size(max = 5000).
export const MAX_GROUP_DESCRIPTION_LENGTH = 5000;

/** FEED-13 / FEED-16: the sport and the community a new personal post is sent with (B9 checks them on the server). */
export interface PostTarget {
  sportId?: number;
  targetCountryId?: number;
  targetRegionId?: number;
}

export interface CreatePostPayload {
  content: string;
  latitude?: number;
  longitude?: number;
  locationName?: string;
  sportId?: number;
  /** B9: only with a sport, on a public USER_FEED post; a region only with its country. */
  targetCountryId?: number;
  targetRegionId?: number;
  groupId?: number;
  postType?: PostType;
  visibility?: PostVisibility;
  /** CLIENT-MEDIA-4 (B13): ids of confirmed pictures (`POST /api/media`), in display order, at most 10. Never URLs: the server refuses `mediaUrls`. */
  mediaIds?: string[];
  broadcastEndTime?: string; // ISO timestamp; GROUP_BROADCAST only, server defaults to now()+24h if omitted
}

export interface CreateCommentPayload {
  content: string;
  parentCommentId?: number;
}

// CreateCommentRequest.content's real server-side @Size(max = 1000) —
// enforced client-side too (FEED-2) so the textarea/input never lets a user
// type past what the backend will actually accept.
export const MAX_COMMENT_LENGTH = 1000;

// CreatePostRequest.content's real server-side @Size(max = 5000), same
// reasoning as MAX_COMMENT_LENGTH above (FEED-3).
export const MAX_POST_LENGTH = 5000;

// Matches Spring Data's Page<T> JSON serialization exactly (confirmed
// against the real controllers — every paginated feed/group/hashtag
// endpoint returns this shape wrapped in ApiResponse<T>).
export interface PageResponse<T> {
  content: T[];
  totalPages: number;
  totalElements: number;
  number: number; // current page index, 0-based
  size: number;
  first: boolean;
  last: boolean;
  numberOfElements: number;
  empty: boolean;
}

export type PagedApiResponse<T> = ApiResponse<PageResponse<T>>;

/**
 * B8/FEED-15: `GET /api/posts/feed` is read by id cursor, not by page number. `topId` and `bottomId`
 * are the largest and smallest post ids the caller holds once this page is added (Snowflake ids, so
 * strings; null while it holds nothing); `hasMore` covers both sides (newer than the top, older than
 * the bottom). Typed 1:1 against the server's `CursorPage`.
 */
export interface CursorPage<T> {
  content: T[];
  topId: string | null;
  bottomId: string | null;
  hasMore: boolean;
}

export type CursorApiResponse<T> = ApiResponse<CursorPage<T>>;

/** CLIENT-GL-50 part 2 — one member of `GET /groups/{groupId}/members/search` (B23). Typed 1:1 against
 * `GroupMemberSearchResultResponse`; nothing else is ever sent (no role, email or status). */
export interface GroupMemberSearchResult {
  userId: string;
  fullName: string;
  avatarUrl: string | null;
}
