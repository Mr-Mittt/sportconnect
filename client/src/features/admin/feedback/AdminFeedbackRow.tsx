import { formatFullDateTime } from '@/shared/lib/timestamp';
import { initialsFor } from '@/shared/lib/initialsFor';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import type { AdminFeedbackItem } from './types';

/**
 * CLIENT-FEEDBACK-2: one feedback message in the admin list. The sender is shown by the real name the server resolved (a
 * deactivated sender keeps it); a sender whose row is gone is "Unknown user". The message keeps its line breaks and wraps
 * long words, and the page path is plain text, never a link.
 */
export function AdminFeedbackRow({ item }: { item: AdminFeedbackItem }) {
  const name = item.senderName ?? 'Unknown user';
  return (
    <li className="flex gap-3 border-hairline-b border-border py-3">
      <Avatar className="size-8 shrink-0">
        {item.avatarUrl !== null && <AvatarImage src={item.avatarUrl} alt="" />}
        <AvatarFallback>{initialsFor(name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-2sm font-medium text-text-primary">{name}</span>
          <time dateTime={item.createdAt} className="text-2xs text-text-muted">
            {formatFullDateTime(item.createdAt)}
          </time>
        </div>
        <p className="mt-1 text-2sm break-words whitespace-pre-wrap text-text-primary">
          {item.message}
        </p>
        <p className="mt-1 font-mono text-2xs break-all text-text-muted">{item.pagePath}</p>
      </div>
    </li>
  );
}
