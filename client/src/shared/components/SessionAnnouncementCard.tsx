import { IconCalendarEvent } from '@tabler/icons-react';
import { CopyLinkButton } from '@/shared/components/CopyLinkButton';
import type { Post } from '@/features/feed/types';
import { postLink } from '@/shared/lib/shareLinks';
import { systemEntryText } from '@/shared/lib/systemEntryText';
import { formatFullDateTime, formatTimestamp } from '@/shared/lib/timestamp';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { useTranslation } from 'react-i18next';
import { UserName } from './UserName';

interface SessionAnnouncementCardProps {
  post: Post;
  /** The session the post announces (`systemParams.sessionId`, already parsed by the caller). */
  sessionId: number;
  /** Opens the session detail; the detail shows the session's current status or its "not available" state. */
  onOpenSession: (sessionId: number) => void;
}

function initialsFor(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/**
 * CLIENT-SESSION-78: the Home feed card of a `SESSION_ANNOUNCEMENT` post. Same layout as `PostCard` (host, time) with the sentence from `systemEntryText`, but no sport badge (Home has no "All" pill, so the sport is the active one), no options menu, like or comment: the server never
 * edits, deletes or lets anyone comment on it. Only the title is shown (the details are CLIENT-SESSION-80); the copy-link button sits right-aligned beside it.
 */
export function SessionAnnouncementCard({
  post,
  sessionId,
  onOpenSession,
}: SessionAnnouncementCardProps) {
  const { t } = useTranslation('sharedComponents');
  const displayName = post.userFullName ?? t('postCard.unknownUser');
  const text = systemEntryText(post.systemCode, post.systemParams, post.content);
  const title = post.systemParams?.title ?? text;

  return (
    <article className="border-hairline rounded-xl border-border bg-surface-2 p-3.5">
      <div className="mb-2 flex items-center gap-2.5">
        <Avatar className="size-9">
          {post.userAvatarUrl !== null && <AvatarImage src={post.userAvatarUrl} alt="" />}
          <AvatarFallback className="bg-surface-1 text-text-primary">
            {initialsFor(displayName)}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1">
          <div className="text-sm font-medium text-text-primary">
            <UserName userId={post.userFullName === null ? null : post.userId} name={displayName} />
          </div>
          <div className="text-xs text-text-muted" title={formatFullDateTime(post.createdAt)}>
            {formatTimestamp(post.createdAt)}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={t('sessionAnnouncementCard.openSession', { title })}
          onClick={() => onOpenSession(sessionId)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg bg-surface-1 p-2.5 text-left text-sm leading-normal text-text-primary hover:text-text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
        >
          <IconCalendarEvent className="size-5 shrink-0 text-text-secondary" aria-hidden="true" />
          <span>{text}</span>
        </button>
        <CopyLinkButton getUrl={() => postLink(post.id)} />
      </div>
    </article>
  );
}
