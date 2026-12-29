import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import type { GroupInvitation, GroupMember } from '@/features/feed/types';
import { formatNameList } from '@/shared/lib/formatNameList';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { UserName } from '@/shared/components/UserName';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import type { ApprovalQueueItem } from '../useGroupMembersTabData';
import { EmptyHint } from '@/shared/components/EmptyHint';

function initialsFor(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

type Translate = ReturnType<typeof useOverridableText>;

function matchesQuery(name: string, query: string): boolean {
  return query === '' || name.toLowerCase().includes(query.toLowerCase());
}

interface MemberRowProps {
  /** FRIEND-4: set for a member row (the name opens the user info card); an invitation or join-request row has none. */
  userId?: string;
  avatarUrl: string | null;
  name: string;
  subtitle?: string;
  action?: React.ReactNode;
  isCurrentUser?: boolean;
  t: Translate;
}

function MemberRow({ userId, avatarUrl, name, subtitle, action, isCurrentUser = false, t }: MemberRowProps) {
  return (
    <div className="border-hairline flex items-center justify-between gap-3 rounded-lg border-border p-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar className="size-8 shrink-0">
          {avatarUrl !== null && <AvatarImage src={avatarUrl} alt="" />}
          <AvatarFallback className="bg-surface-1 text-2xs text-text-primary">
            {initialsFor(name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="truncate text-2sm font-medium text-text-primary">
            <UserName userId={userId} name={name} />
            {isCurrentUser && <span className="font-normal text-text-muted">{` ${t('members.you')}`}</span>}
          </div>
          {subtitle !== undefined && <div className="text-2xs text-text-muted">{subtitle}</div>}
        </div>
      </div>
      {action !== undefined && <div className="shrink-0">{action}</div>}
    </div>
  );
}

interface SectionProps {
  title: string;
  isLoading: boolean;
  isError: boolean;
  onRetry?: () => void;
  totalCount: number;
  filteredCount: number;
  children: React.ReactNode;
  t: Translate;
}

function Section({
  title,
  isLoading,
  isError,
  onRetry,
  totalCount,
  filteredCount,
  children,
  t,
}: SectionProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-2sm font-semibold text-text-primary">{title}</h3>
      {isLoading && <p className="text-2sm text-text-muted">{t('members.loading')}</p>}
      {isError && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-2sm text-text-danger">
            {t('members.loadError')}
          </p>
          {onRetry !== undefined && (
            <button
              type="button"
              onClick={onRetry}
              className="cursor-pointer rounded-lg border-hairline border-border px-2.5 py-1 text-2xs font-medium text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
            >
              {t('members.retry')}
            </button>
          )}
        </div>
      )}
      {!isLoading && !isError && totalCount === 0 && (
        <EmptyHint>{t('members.empty')}</EmptyHint>
      )}
      {!isLoading && !isError && totalCount > 0 && filteredCount === 0 && (
        <EmptyHint>{t('members.noMatches')}</EmptyHint>
      )}
      {!isLoading && !isError && filteredCount > 0 && (
        <div className="flex flex-col gap-2">{children}</div>
      )}
    </section>
  );
}

function invitationStatusLabel(invitation: GroupInvitation, t: Translate): string {
  if (invitation.status === 'pending_owner') return t('members.pendingOwner');
  const firstName = invitation.inviteeFullName.split(' ')[0] ?? invitation.inviteeFullName;
  return t('members.awaiting', { firstName });
}

/** GRP-7: the prospective-member name for either approval-queue row type —
 * the requester for a join request, the invitee (not the inviter) for an
 * invitation, matching "find member"'s filter target either way. */
function approvalQueueItemName(item: ApprovalQueueItem): string {
  return item.type === 'join_request' ? item.data.userFullName : item.data.inviteeFullName;
}

interface GroupMembersTabProps {
  canManage: boolean;
  /** The signed-in user's id — flags their own row with "(you)" in the
   * Group administrator/Members lists. */
  currentUserId: string | undefined;
  /** GRP-7: join requests and pending_owner invitations merged into one
   * chronological list — see `useGroupMembersTabData`'s `ApprovalQueueItem`. */
  approvalQueue: ApprovalQueueItem[];
  isApprovalQueueLoading: boolean;
  isApprovalQueueError: boolean;
  onRetryApprovalQueue: () => void;
  onAcceptItem: (item: ApprovalQueueItem) => void;
  onDeclineItem: (item: ApprovalQueueItem) => void;
  isAcceptingItem: boolean;
  isDecliningItem: boolean;
  sentInvitations: GroupInvitation[];
  isSentInvitationsLoading: boolean;
  isSentInvitationsError: boolean;
  onRetrySentInvitations: () => void;
  /** GRP-7 addendum: cancel one of the caller's own `pending_owner` sent
   * invitations — every `sentInvitations` row is already the caller's own,
   * so this needs no extra ownership check, only the status gate below. */
  onCancelInvitation: (invitationId: number) => void;
  isCancelingInvitation: boolean;
  administrators: GroupMember[];
  members: GroupMember[];
  isMembersLoading: boolean;
  isMembersError: boolean;
  onRetryMembers: () => void;
  /** Fires with the current "find member" text, trimmed — pre-fills InviteFriendModal. */
  onInviteFriend: (query: string) => void;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * GRP-3's Members tab — a shared "find member" filter + "Invite friend"
 * button, then 5 status-grouped lists loaded together whenever the tab is
 * active (data comes from the parent's `useGroupMembersTabData()`, this
 * component stays presentational/controlled per client/CLAUDE.md).
 *
 * The search input's value is local, transient UI state — same "component
 * owns its own input, read at click time" precedent as
 * `GroupDiscoveryPanel`'s `query` — filtering happens client-side against
 * each row's display name (case-insensitive substring, no debounce, matches
 * the literal spec) since none of the backing endpoints support a keyword
 * filter (GRP-3 open decision #2).
 *
 * "Waiting for group approve" only renders for `canManage` (owner/admin) —
 * a member calling either backing endpoint would 400, so the parent hook
 * never even fires those requests for them. GRP-7 merges join requests and
 * `pending_owner` invitations into this one section (`approvalQueue`) —
 * both Accept/Decline buttons reuse the same labels regardless of which
 * underlying type the row is, since the difference is invisible to the
 * user. "Waiting for user accept" instead hides itself when *empty* (per
 * spec), independent of role — any member can see invitations they
 * personally sent — using the *unfiltered* count, not the search-filtered
 * one, so typing into "find member" never makes this section
 * reappear/disappear on its own. GRP-7 addendum: a "Waiting for user
 * accept" row also gets a "Withdraw" button, but only while `status ===
 * 'pending_owner'` — once an owner/admin has approved it, it's out of the
 * inviter's hands (matches the backend's own `cancelInvitation` status
 * gate). The prop/handler names still say "cancel" (matching the backend
 * method name) — only the button's visible label reads "Withdraw".
 */
export function GroupMembersTab({
  canManage,
  currentUserId,
  approvalQueue,
  isApprovalQueueLoading,
  isApprovalQueueError,
  onRetryApprovalQueue,
  onAcceptItem,
  onDeclineItem,
  isAcceptingItem,
  isDecliningItem,
  sentInvitations,
  isSentInvitationsLoading,
  isSentInvitationsError,
  onRetrySentInvitations,
  onCancelInvitation,
  isCancelingInvitation,
  administrators,
  members,
  isMembersLoading,
  isMembersError,
  onRetryMembers,
  onInviteFriend,
  i18nOverridePrefix,
}: GroupMembersTabProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [query, setQuery] = useState('');

  const filteredApprovalQueue = approvalQueue.filter((item) => matchesQuery(approvalQueueItemName(item), query));
  const filteredAdministrators = administrators.filter((member) => matchesQuery(member.userFullName, query));
  const filteredMembers = members.filter((member) => matchesQuery(member.userFullName, query));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('members.findMember')}
          aria-label={t('members.findMember')}
          className="w-auto min-w-0 flex-1 sm:max-w-64"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => onInviteFriend(query.trim())}
        >
          <IconSearch className="size-4" aria-hidden="true" />
          {t('members.inviteFriend')}
        </Button>
      </div>

      {canManage && (
        <Section
          t={t}
          title={t('members.approvalTitle')}
          isLoading={isApprovalQueueLoading}
          isError={isApprovalQueueError}
          onRetry={onRetryApprovalQueue}
          totalCount={approvalQueue.length}
          filteredCount={filteredApprovalQueue.length}
        >
          {filteredApprovalQueue.map((item) => (
            <MemberRow
              t={t}
              key={`${item.type}-${item.data.id}`}
              userId={item.type === 'join_request' ? item.data.userId : item.data.inviteeId}
              avatarUrl={item.type === 'join_request' ? item.data.userAvatarUrl : null}
              name={approvalQueueItemName(item)}
              subtitle={
                item.type === 'invitation'
                  ? t('members.invitedBy', { names: formatNameList(item.data.inviterFullNames) })
                  : undefined
              }
              action={
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isDecliningItem}
                    onClick={() => onDeclineItem(item)}
                  >
                    {t('members.decline')}
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={isAcceptingItem}
                    onClick={() => onAcceptItem(item)}
                  >
                    {t('members.accept')}
                  </Button>
                </div>
              }
            />
          ))}
        </Section>
      )}

      {sentInvitations.length > 0 && (
        <Section
          t={t}
          title={t('members.sentTitle')}
          isLoading={isSentInvitationsLoading}
          isError={isSentInvitationsError}
          onRetry={onRetrySentInvitations}
          totalCount={sentInvitations.length}
          filteredCount={sentInvitations.filter((inv) => matchesQuery(inv.inviteeFullName, query)).length}
        >
          {sentInvitations
            .filter((invitation) => matchesQuery(invitation.inviteeFullName, query))
            .map((invitation) => (
              <MemberRow
                t={t}
                key={invitation.id}
                userId={invitation.inviteeId}
                avatarUrl={null}
                name={invitation.inviteeFullName}
                subtitle={invitationStatusLabel(invitation, t)}
                action={
                  invitation.status === 'pending_owner' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isCancelingInvitation}
                      onClick={() => onCancelInvitation(invitation.id)}
                    >
                      {t('members.withdraw')}
                    </Button>
                  ) : undefined
                }
              />
            ))}
        </Section>
      )}

      <Section
        t={t}
        title={t('members.adminTitle')}
        isLoading={isMembersLoading}
        isError={isMembersError}
        onRetry={onRetryMembers}
        totalCount={administrators.length}
        filteredCount={filteredAdministrators.length}
      >
        {filteredAdministrators.map((member) => (
          <MemberRow
            t={t}
            key={member.id}
            userId={member.userId}
            avatarUrl={member.userAvatarUrl}
            name={member.userFullName}
            subtitle={member.roleName === 'group_owner' ? t('members.owner') : t('members.admin')}
            isCurrentUser={member.userId === currentUserId}
          />
        ))}
      </Section>

      <Section
        t={t}
        title={t('members.membersTitle')}
        isLoading={isMembersLoading}
        isError={isMembersError}
        onRetry={onRetryMembers}
        totalCount={members.length}
        filteredCount={filteredMembers.length}
      >
        {filteredMembers.map((member) => (
          <MemberRow
            t={t}
            key={member.id}
            userId={member.userId}
            avatarUrl={member.userAvatarUrl}
            name={member.userFullName}
            isCurrentUser={member.userId === currentUserId}
          />
        ))}
      </Section>

      <section aria-label={t('members.blacklist')} className="flex flex-col gap-2">
        <h3 className="text-2sm font-semibold text-text-primary">{t('members.blacklist')}</h3>
        <p className="text-2sm text-text-muted">{t('members.comingSoon')}</p>
      </section>
    </div>
  );
}
