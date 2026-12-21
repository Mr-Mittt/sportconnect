import { SystemNoticeLine } from '@/shared/components/SystemNoticeLine';
import {
  IconDotsVertical,
  IconHeart,
  IconHeartFilled,
  IconSend,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_COMMENT_LENGTH, type Comment } from '@/features/feed/types';
import { useAuthGate } from '@/shared/auth/useAuthGate';
import { MentionInput, type MentionDraft, type MentionInputHandle, type MentionSource } from '@/shared/components/MentionInput';
import { MentionText } from '@/shared/components/MentionText';
import { isEmptyDraft, serialize, trimSegments } from '@/shared/lib/mentionMarkup';
import { formatFullDateTime, formatTimestamp } from '@/shared/lib/timestamp';
import { systemEntryText } from '@/shared/lib/systemEntryText';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { cn } from '@/shared/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button, POST_BUTTON_DISABLED_OVERRIDE } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { groupReplies } from '@/shared/lib/groupReplies';
import { PostText } from './PostText';
import { UserName } from './UserName';

interface CommentItemProps {
  comment: Comment;
  /** CLIENT-SESSION-79: later replies of the same user written within 30 s of this one; their texts stack under this header, with no like of their own. */
  followUps?: Comment[];
  /** CLIENT-SESSION-79: a continuation line of a group of replies from one user: no avatar (its place stays empty). */
  hideAvatar?: boolean;
  currentUserId: string | undefined;
  /** The reply composer's avatar. */
  currentUser?: { fullName: string; avatarUrl: string | null };
  onToggleLike: (comment: Comment) => void;
  onDelete: (comment: Comment) => void;
  onReply: (parentCommentId: number, content: string) => void;
  isSubmittingReply: boolean;
  /** A hashtag inside a comment's own text is clickable too (FEED-6
   * follow-up) — same convention as PostCard's `onHashtagClick('#tag')`.
   * Optional (CLIENT-SESSION-8): omit it to render `comment.content` as
   * plain text instead — session comments have no hashtag-click destination,
   * unlike Post comments. */
  onHashtagClick?: (tag: string) => void;
  /** CLIENT-I18N-4: i18next `"namespace:key.path"` prefix overriding this component's default
   * copy (`sharedComponents.commentItem.*`) for a specific caller. No current caller passes
   * this. */
  i18nOverridePrefix?: string;
  /** CLIENT-GL-50: session comments only. With it the comment text draws its `@[Name](id)` tags as chips and the reply
   * box is a chip composer offering these people; without it (Post comments) both stay plain text. */
  mentionSource?: MentionSource;
  /** Told whether the open reply box holds text (the modal asks before closing over an unsent reply). */
  onDraftChange?: (key: string, hasDraft: boolean) => void;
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
 * A single comment or reply row, recursive for one level of nesting
 *
 * A `SESSION_SYSTEM` comment (SESSION-21, rendered by CLIENT-SESSION-13) takes an
 * early return at the top and renders as a centered, avatar-less thread event —
 * see the comment on that branch for why it returns rather than hiding affordances
 * one by one. Everything documented below applies only to a `USER` comment.
 *
 * (`comment.replies` — the backend guarantees a reply is never itself
 * replied to, per A4, so this never recurses past depth 2). "Reply" only
 * renders for root comments (`comment.parentCommentId === null`) — matching
 * that same server-side constraint rather than relying on a caller-supplied
 * flag.
 *
 * Own-comment options (top-right of the comment, next to the author/timestamp row) are a
 * `DropdownMenu` — same "..." options-menu pattern `PostCard` already uses for a caller's own
 * post (`IconDotsVertical` trigger + `DropdownMenuItem`s). `modal={false}` is required here
 * (unlike PostCard's, which isn't always inside a Dialog): `CommentItem` is always rendered
 * inside a Dialog (`CommentSection`/`SessionDetailModal`), and a default-modal DropdownMenu
 * nested inside a Dialog silently fails to open — same root cause `CreateSessionModal`'s
 * `LocationFavoritesDropdown` hit and fixed first (see its own notes).
 * **Edit is UI scaffolding only** — disabled, no backend `updateComment` endpoint exists yet
 * (checked directly against `CommentService`/`CommentServiceImpl`, confirmed absent). Shown
 * disabled rather than wired to a no-op, so it doesn't look like a working save that silently
 * discards the caller's edit.
 */
/** Replies are listed newest first (owner, 2026-11-14): by creation time, the id breaking a tie. */
function newestFirst(replies: Comment[]): Comment[] {
  return [...replies].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
}

export function CommentItem({
  comment,
  followUps = [],
  hideAvatar = false,
  currentUserId,
  currentUser,
  onToggleLike,
  onDelete,
  onReply,
  isSubmittingReply,
  onHashtagClick,
  i18nOverridePrefix,
  mentionSource,
  onDraftChange,
}: CommentItemProps) {
  const t = useOverridableText('sharedComponents', i18nOverridePrefix);
  const gate = useAuthGate();
  const [showReplyBox, setShowReplyBox] = useState(false);
  const [replyContent, setReplyContent] = useState('');
  // Once anything was typed (even if it was cleared again) leaving the box no longer closes it.
  const [replyTouched, setReplyTouched] = useState(false);
  const replyInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (showReplyBox) replyInput.current?.focus();
  }, [showReplyBox]);
  // CLIENT-GL-50: the chip reply box (session comments).
  const [replyDraft, setReplyDraft] = useState<MentionDraft>({ segments: [], stored: '', plain: '' });
  const [replyQuery, setReplyQuery] = useState<string | null>(null);
  const onSourceQuery = mentionSource?.onQueryChange;
  // Only an open reply box talks to the shared source: every comment of the thread mounts one of these, and a closed
  // one must not reset what the composer (or another reply box) is searching for.
  useEffect(() => {
    if (!showReplyBox) return undefined;
    onSourceQuery?.(replyQuery);
    return () => onSourceQuery?.(null);
  }, [onSourceQuery, replyQuery, showReplyBox]);
  const sourceOptions = mentionSource?.options;
  const replyOptions = useMemo(() => {
    if (replyQuery === null) return [];
    const tagged = new Set(replyDraft.segments.flatMap((segment) => (segment.kind === 'mention' ? [segment.userId] : [])));
    return (sourceOptions ?? []).filter((person) => !tagged.has(person.id));
  }, [replyQuery, replyDraft.segments, sourceOptions]);
  const replyHandle = useRef<MentionInputHandle>(null);
  const closeReply = () => {
    setReplyContent('');
    setReplyDraft({ segments: [], stored: '', plain: '' });
    setReplyQuery(null);
    setReplyTouched(false);
    setShowReplyBox(false);
  };
  const replyIsEmpty =
    mentionSource === undefined ? replyContent.trim().length === 0 : isEmptyDraft(replyDraft.segments);
  const replyKey = `reply-${comment.id}`;
  const hasReplyDraft = showReplyBox && !replyIsEmpty;
  useEffect(() => {
    onDraftChange?.(replyKey, hasReplyDraft);
  }, [onDraftChange, replyKey, hasReplyDraft]);
  useEffect(() => () => onDraftChange?.(replyKey, false), [onDraftChange, replyKey]);

  const isOwnComment = currentUserId !== undefined && comment.userId === currentUserId;
  const canReply = comment.parentCommentId === null;

  // CLIENT-SESSION-13. Returns before every user-comment affordance below rather
  // than conditionally hiding each one: a system entry has no avatar, no bubble,
  // no options menu, no like, no reply box, and no replies, so an early return is
  // both simpler and impossible to partially forget. `content` is server-templated
  // ("Priya Shah joined the session", "The session has started") and rendered
  // verbatim — never re-resolve the name client-side, it was baked in at write time.
  //
  // Suppressing the actions is correctness, not styling: SESSION-21 rejects a like,
  // reply, or delete on a system entry server-side, so rendering those buttons would
  // offer the caller something the API refuses.
  if (comment.commentType === 'SESSION_SYSTEM') {
    return (
      <SystemNoticeLine
        text={systemEntryText(comment.systemCode, comment.systemParams, comment.content)}
        trailing={
          // The dash lives inside the timestamp rather than as its own element, so a wrap can never
          // strand it alone at the end of the first line.
          <span className="text-2xs italic text-text-muted" title={formatFullDateTime(comment.createdAt)}>
            - {formatTimestamp(comment.createdAt)}
          </span>
        }
      />
    );
  }

  // A post comment (hashtags clickable) draws chips and hashtags; a session comment draws chips only.
  const renderText = (text: string) =>
    onHashtagClick !== undefined ? (
      <PostText text={text} onHashtagClick={onHashtagClick} className="text-2sm text-text-primary" />
    ) : (
      <MentionText text={text} className="text-2sm text-text-primary" />
    );

  const submitReply = () => {
    if (replyIsEmpty) return;
    onReply(comment.id, mentionSource === undefined ? replyContent.trim() : serialize(trimSegments(replyDraft.segments)));
    closeReply();
  };

  return (
    <div>
      <div className="flex items-start gap-2">
        {hideAvatar ? (
          <span className="size-7 shrink-0" aria-hidden="true" />
        ) : (
          <Avatar className="size-7 shrink-0">
            {comment.userAvatarUrl !== null && <AvatarImage src={comment.userAvatarUrl} alt="" />}
            <AvatarFallback className="bg-surface-1 text-2xs text-text-primary">
              {initialsFor(comment.userFullName)}
            </AvatarFallback>
          </Avatar>
        )}
        <div className="min-w-0 flex-1">
          <div className="rounded-lg bg-surface-1 px-2.5 py-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-2sm font-medium text-text-primary">
                <UserName userId={comment.userId} name={comment.userFullName} />
              </span>
              <span className="text-2xs text-text-muted" title={formatFullDateTime(comment.createdAt)}>
                {formatTimestamp(comment.createdAt)}
              </span>
              <button
                type="button"
                aria-pressed={comment.isLikedByCurrentUser}
                aria-label={
                  comment.isLikedByCurrentUser ? t('commentItem.unlike') : t('commentItem.like')
                }
                onClick={() => gate.guard(onToggleLike)(comment)}
                className={cn(
                  'flex cursor-pointer items-center gap-1 rounded p-0.5 text-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
                  comment.isLikedByCurrentUser ? 'text-text-danger' : 'text-text-secondary',
                )}
              >
                {comment.isLikedByCurrentUser ? (
                  <IconHeartFilled className="size-3.5" aria-hidden="true" />
                ) : (
                  <IconHeart className="size-3.5" aria-hidden="true" />
                )}
                {comment.likeCount}
              </button>
              {isOwnComment && (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={t('commentItem.commentOptions')}
                      className="ml-auto cursor-pointer rounded p-0.5 text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                    >
                      <IconDotsVertical className="size-3.5" aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-36">
                    <DropdownMenuItem
                      onSelect={() => onDelete(comment)}
                      className="text-text-danger"
                    >
                      <IconTrash className="size-3.5" aria-hidden="true" />
                      {t('commentItem.delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            {renderText(comment.content)}
            {/* CLIENT-SESSION-79: the later replies of this burst, oldest first, under the same header. They have no heart; the
                caller's own keep a delete in a small options button. */}
            {followUps.map((followUp) => (
              <div key={followUp.id} className="mt-1 flex items-start gap-1" data-testid="reply-follow-up">
                <div className="min-w-0 flex-1">{renderText(followUp.content)}</div>
                {followUp.userId === currentUserId && (
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={t('commentItem.commentOptions')}
                        className="cursor-pointer rounded p-0.5 text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                      >
                        <IconDotsVertical className="size-3.5" aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-36">
                      <DropdownMenuItem onSelect={() => onDelete(followUp)} className="text-text-danger">
                        <IconTrash className="size-3.5" aria-hidden="true" />
                        {t('commentItem.delete')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            ))}
          </div>
          {canReply && (
            <div className="mt-1 flex items-center gap-3 px-1">
              <button
                type="button"
                onClick={() => gate.guard(() => setShowReplyBox((open) => !open))()}
                className="cursor-pointer rounded p-0.5 text-2xs font-medium text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
              >
                {t('commentItem.reply')}
              </button>
            </div>
          )}

          {/* CLIENT-SESSION-79: the reply box and every reply are one block; the composer's avatar and the replies' avatars share
              its left edge (no indent of their own). */}
          {(showReplyBox || comment.replies.length > 0) && (
          <div className="mt-2 flex flex-col" data-testid="replies-block">
          {showReplyBox && (
            <div className={cn('flex items-center gap-2', comment.replies.length > 0 && 'mb-2')}>
              <Avatar className="size-7 shrink-0">
                {currentUser?.avatarUrl != null && (
                  <AvatarImage src={currentUser.avatarUrl} alt="" />
                )}
                <AvatarFallback className="bg-surface-1 text-2xs text-text-primary">
                  {currentUser !== undefined ? initialsFor(currentUser.fullName) : ''}
                </AvatarFallback>
              </Avatar>
              {mentionSource !== undefined ? (
                <MentionInput
                  ref={replyHandle}
                  focusOnMount
                  ariaLabel={t('commentItem.replyPlaceholder', { name: comment.userFullName })}
                  placeholder={t('commentItem.replyPlaceholder', { name: comment.userFullName })}
                  maxLength={MAX_COMMENT_LENGTH}
                  options={replyOptions}
                  pickerLabel={t('commentItem.mentionLabel')}
                  onQueryChange={setReplyQuery}
                  onChange={(draft) => {
                    setReplyDraft(draft);
                    setReplyTouched(true);
                  }}
                  onSubmit={submitReply}
                  // Leaving the box without ever typing closes it.
                  onBlur={() => {
                    if (!replyTouched) closeReply();
                  }}
                />
              ) : (
                <input
                  ref={replyInput}
                  type="text"
                  value={replyContent}
                  data-unsent={replyIsEmpty ? undefined : 'true'}
                  onChange={(event) => {
                    setReplyContent(event.target.value.slice(0, MAX_COMMENT_LENGTH));
                    setReplyTouched(true);
                  }}
                  // Leaving the box without ever typing closes it.
                  onBlur={() => {
                    if (!replyTouched) closeReply();
                  }}
                  placeholder={t('commentItem.replyPlaceholder', { name: comment.userFullName })}
                  aria-label={t('commentItem.replyPlaceholder', { name: comment.userFullName })}
                  maxLength={MAX_COMMENT_LENGTH}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') submitReply();
                  }}
                  className="min-w-0 flex-1 rounded-lg border-hairline border-border bg-surface-1 px-3 py-1.5 text-2sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                />
              )}
              {replyIsEmpty ? (
                // Nothing to send: the button is the red X that closes the box.
                <button
                  type="button"
                  aria-label={t('commentItem.cancelReply')}
                  title={t('commentItem.cancelReply')}
                  onClick={closeReply}
                  className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-danger hover:bg-bg-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                >
                  <IconX className="size-4" aria-hidden="true" />
                </button>
              ) : (
                <Button
                  variant="primary"
                  size="icon"
                  aria-label={t('commentItem.post')}
                  onClick={submitReply}
                  disabled={isSubmittingReply}
                  className={cn(
                    'cursor-pointer rounded-full disabled:cursor-default',
                    POST_BUTTON_DISABLED_OVERRIDE,
                  )}
                >
                  <IconSend className="size-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          )}

          {comment.replies.length > 0 && (
            <div className="flex flex-col">
              {groupReplies(newestFirst(comment.replies)).flatMap((group) =>
                group.lines.map((line, index) => (
                  <CommentItem
                    key={line.head.id}
                    comment={line.head}
                    followUps={line.followUps}
                    hideAvatar={index > 0}
                    currentUserId={currentUserId}
                    currentUser={currentUser}
                    onToggleLike={onToggleLike}
                    onDelete={onDelete}
                    onReply={onReply}
                    isSubmittingReply={isSubmittingReply}
                    onHashtagClick={onHashtagClick}
                    i18nOverridePrefix={i18nOverridePrefix}
                    mentionSource={mentionSource}
                  />
                )),
              )}
            </div>
          )}
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
