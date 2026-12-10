import { useEffect, useMemo, useRef, useState, type Ref } from 'react';
import type { Comment } from '@/features/feed/types';
import { CommentItem } from '@/shared/components/CommentItem';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { EmptyHint } from '@/shared/components/EmptyHint';
import type { MentionSource } from '@/shared/components/MentionInput';
import { SystemNoticeLine } from '@/shared/components/SystemNoticeLine';
import { systemEntryText } from '@/shared/lib/systemEntryText';
import { composerScrollDelta } from '../composerScroll';
import { groupSystemRuns } from '../systemRuns';
import type { RecordCommandNotice } from '../hooks/useRecordCommands';
import { SessionCommentComposer, type ComposerCommands } from './SessionCommentComposer';

const RUN_CLICK_SCROLL_GRACE_MS = 300;

interface SessionCommentSectionProps {
  /** i18next `"namespace:key.path"` prefix that overrides this component's copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
  currentUserId: string | undefined;
  /** The composer at the top of the thread. */
  currentUser: { fullName: string; avatarUrl: string | null } | undefined;
  onAddComment: (content: string) => void;
  comments: Comment[];
  isLoading: boolean;
  isError: boolean;
  /** SESSION-10 gates this thread to JOINED/REQUESTED/INVITED participants (or a group member
   * for a group-linked session); the client can't reliably tell that ahead of time (no
   * `callerParticipation` yet — CLIENT-SESSION-9), so a 403 on the comments fetch is read as
   * "not visible" and this whole section renders nothing, rather than an error message. */
  isForbidden: boolean;
  hasMore: boolean;
  isFetchingMore: boolean;
  onFetchMore: () => void;
  onAddReply: (parentCommentId: number, content: string) => void;
  isPosting: boolean;
  onDeleteComment: (comment: Comment) => void;
  onToggleCommentLike: (comment: Comment) => void;
  /** CLIENT-GL-39: record commands for the composer (only for someone who can log results). */
  commands?: ComposerCommands;
  /** CLIENT-GL-39: caller-only lines (a command's error) in the system-comment look; never stored. */
  notices?: RecordCommandNotice[];
  /** CLIENT-GL-50: the people an `@` offers in the composer and the reply boxes; also turns tags in the thread into chips. */
  mentionSource?: MentionSource;
  /** The caret goes into the composer when the modal opens. */
  composerFocusRef?: Ref<{ focus: () => void }>;
  /** Told whether the composer or a reply box holds text (the modal asks before closing over it). */
  onDraftChange?: (key: string, hasDraft: boolean) => void;
}

/**
 * CLIENT-SESSION-8's discussion section — an inline block rendered directly inside
 * `SessionDetailModal`'s own scrollable content, not a nested Dialog (this codebase's
 * `SessionDetailModal` is already a Dialog, and stacking two broke earlier
 * `CreateSessionModal` attempts — see `useDiscoverModalData`'s notes on the same constraint).
 * Reuses `CommentItem` (one-level reply nesting, per-comment likes) without the hashtag-click
 * wiring Post's `CommentSection` gives it — session comments render as plain text, no linking
 * destination exists here. No visible "Discussion" heading — mirrors Post's own `CommentSection`,
 * which has no "Comments" label either, just the like button then the thread directly. `aria-label`
 * on the wrapping `<section>` still names the region for assistive tech/tests, without a visible
 * on-screen label.
 *
 * CLIENT-SESSION-10: no longer owns the comment composer — `SessionDetailModal` renders
 * `SessionCommentComposer` separately in its pinned footer (design-reference-session-modal.html).
 * Post-ship: no longer owns the session-like button either — `SessionDetailModal` renders it as a
 * sibling directly above this section's own hairline-top border (was previously the first thing
 * inside it, below that border) — same `isCommentsForbidden` gate keeps it hidden together with
 * the rest of the Discussion content. This component is now just the thread + "view more".
 */
export function SessionCommentSection({
  currentUserId,
  currentUser,
  onAddComment,
  comments,
  isLoading,
  isError,
  isForbidden,
  hasMore,
  isFetchingMore,
  onFetchMore,
  onAddReply,
  isPosting,
  onDeleteComment,
  onToggleCommentLike,
  commands,
  notices = [],
  mentionSource,
  composerFocusRef,
  onDraftChange,
  i18nOverridePrefix,
}: SessionCommentSectionProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  const sectionRef = useRef<HTMLElement>(null);
  // CLIENT-SESSION-79: the runs of system comments the viewer opened (keyed by the run's oldest comment); any scroll of the
  // thread closes them all again. A scroll that the click itself causes (the content grows) is not the viewer's.
  const [expandedRuns, setExpandedRuns] = useState<ReadonlySet<number>>(new Set());
  const lastToggleAt = useRef(0);
  const items = useMemo(() => groupSystemRuns(comments), [comments]);
  // CLIENT-SESSION-79: a composer the viewer focuses in the lower half of the dialog scrolls to the middle. The focus the modal
  // gives it by itself on open (`composerFocusRef`) is skipped, so opening a session never scrolls; a tap or click before the
  // focus (`pointerDown`) always counts.
  const composerRef = useRef<HTMLDivElement>(null);
  const skipAutoFocus = useRef(composerFocusRef !== undefined);
  const pointerDown = useRef(false);
  const centerComposer = () => {
    if (skipAutoFocus.current && !pointerDown.current) {
      skipAutoFocus.current = false;
      return;
    }
    skipAutoFocus.current = false;
    pointerDown.current = false;
    const body = composerRef.current?.closest('[data-thread-scroll]');
    if (!body || !composerRef.current) return;
    const delta = composerScrollDelta(
      body.getBoundingClientRect(),
      composerRef.current.getBoundingClientRect(),
      body.scrollHeight > body.clientHeight,
    );
    if (delta > 0) body.scrollBy({ top: delta, behavior: 'smooth' });
  };
  const hasExpandedRun = expandedRuns.size > 0;
  useEffect(() => {
    if (!hasExpandedRun) return;
    const body = sectionRef.current?.closest('[data-thread-scroll]');
    if (!body) return;
    const collapse = () => {
      if (Date.now() - lastToggleAt.current < RUN_CLICK_SCROLL_GRACE_MS) return;
      setExpandedRuns(new Set());
    };
    body.addEventListener('scroll', collapse, { passive: true });
    return () => body.removeEventListener('scroll', collapse);
  }, [hasExpandedRun]);
  if (isForbidden) return null;

  const renderComment = (comment: Comment) => (
    <CommentItem
      key={comment.id}
      comment={comment}
      currentUserId={currentUserId}
      currentUser={currentUser}
      onToggleLike={onToggleCommentLike}
      onDelete={onDeleteComment}
      onReply={onAddReply}
      isSubmittingReply={isPosting}
      mentionSource={mentionSource}
      onDraftChange={onDraftChange}
    />
  );

  return (
    <section
      ref={sectionRef}
      aria-label={t('comments.title')}
      className="border-hairline-t flex flex-col gap-2 border-border pt-3"
    >
      {/* The composer is the first thing of the thread (owner, 2026-11-14), not pinned in the footer. */}
      <div ref={composerRef} onPointerDownCapture={() => { pointerDown.current = true; }} onFocusCapture={centerComposer}>
      <SessionCommentComposer
        currentUser={currentUser}
        onAddComment={onAddComment}
        isPosting={isPosting}
        commands={commands}
        mentionSource={mentionSource}
        focusOnOpen={composerFocusRef !== undefined}
        focusRef={composerFocusRef}
        onDraftChange={onDraftChange}
        i18nOverridePrefix={i18nOverridePrefix}
      />
      </div>
      {notices.length > 0 && (
        <div className="flex flex-col" data-testid="command-notices">
          {notices.map((notice) => (
            <SystemNoticeLine key={notice.id} text={notice.text} role="status" />
          ))}
        </div>
      )}
      {isLoading && <p className="text-2xs text-text-muted">{t('comments.loading')}</p>}
      {isError && (
        <p role="alert" className="text-2xs text-text-danger">
          {t('comments.error')}
        </p>
      )}
      {!isLoading && !isError && comments.length === 0 && (
        <EmptyHint size="2xs">{t('comments.empty')}</EmptyHint>
      )}
      {!isLoading && !isError && comments.length > 0 && (
        <div className="flex flex-col gap-3">
          {items.map((item) => {
            if (item.kind === 'comment') return renderComment(item.comment);
            if (expandedRuns.has(item.key)) {
              return <div key={`run-${item.key}`}>{item.comments.map(renderComment)}</div>;
            }
            return (
              <button
                key={`run-${item.key}`}
                type="button"
                data-testid="system-run"
                aria-label={t('comments.runExpand', { count: item.comments.length })}
                onClick={() => {
                  lastToggleAt.current = Date.now();
                  setExpandedRuns((open) => new Set(open).add(item.key));
                }}
                className="cursor-pointer rounded-md hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
              >
                <SystemNoticeLine
                  text={`${systemEntryText(item.newest.systemCode, item.newest.systemParams, item.newest.content)} (+${item.hiddenCount})`}
                />
              </button>
            );
          })}
          {hasMore && (
            <button
              type="button"
              onClick={onFetchMore}
              disabled={isFetchingMore}
              className="cursor-pointer self-center rounded-lg border-hairline border-border px-3 py-1.5 text-2xs font-medium text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-60"
            >
              {isFetchingMore ? t('common.loading') : t('comments.viewMore')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
