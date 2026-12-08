import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useComments } from '@/features/feed/hooks/useComments';
import { usePost } from '@/features/feed/hooks/usePost';
import { useAuthGate } from '@/shared/auth/useAuthGate';
import { CommentSection } from '@/shared/components/CommentSection';
import { getApiError } from '@/shared/lib/apiError';
import { SharedItemUnavailable } from './SharedItemUnavailable';

/**
 * CLIENT-SHARE-1: `/posts/:postId` for a signed-out visitor. The same post window the app opens over Home, fed only by the
 * two public reads (`GET /posts/{id}` and its comments: the newest 10, nothing later). Everything that needs an account is
 * wired to the login gate; a post the server does not show a stranger (403/404) is the neutral not-available page.
 */
export function PublicPostPage() {
  const { postId = '' } = useParams<{ postId: string }>();
  const { t } = useTranslation('share');
  const navigate = useNavigate();
  const gate = useAuthGate();
  const postQuery = usePost(postId, true);
  const commentsQuery = useComments(postId, true);

  const category = postQuery.isError ? getApiError(postQuery.error).category : undefined;
  if (category === 'FORBIDDEN' || category === 'NOT_FOUND') return <SharedItemUnavailable kind="post" />;

  const firstPage = commentsQuery.data?.pages[0];
  const comments = firstPage?.content ?? [];
  const hiddenComments = firstPage !== undefined && firstPage.totalElements > comments.length;

  return (
    <CommentSection
      isOpen
      onClose={() => navigate('/')}
      currentUserId={undefined}
      currentUser={undefined}
      post={postQuery.data ?? null}
      sport={null}
      isPostLoading={postQuery.isLoading}
      isPostError={postQuery.isError}
      comments={comments}
      isLoading={commentsQuery.isLoading}
      isError={commentsQuery.isError}
      hasMore={false}
      isFetchingMore={false}
      onFetchMore={() => undefined}
      onAddComment={gate.requireLogin}
      onAddReply={gate.requireLogin}
      isPosting={false}
      onDeleteComment={gate.requireLogin}
      onToggleCommentLike={gate.requireLogin}
      onHashtagClick={gate.requireLogin}
      onTogglePostLike={gate.requireLogin}
      commentsFooter={
        hiddenComments ? <p className="mt-3 text-center text-2sm text-text-muted">{t('signInToSeeMoreComments')}</p> : undefined
      }
    />
  );
}
