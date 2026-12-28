import { useState } from 'react';
import { useAuthStore } from '@/app/authStore';
import { usePostMentionSource } from '@/features/feed/hooks/usePostMentionSource';
import { useCommentsData } from '@/features/feed/useCommentsData';
import { useHashtagResultsData } from '@/features/feed/useHashtagResultsData';
import { usePost } from '@/features/feed/hooks/usePost';
import { usePostErrorGuard } from '@/features/feed/postErrors';
import { sportKeyForId } from '@/features/feed/sportIdMap';
import { CreatePostForm } from '@/shared/components/CreatePostForm';
import { Feed } from '@/shared/components/Feed';
import { CommentSection } from '@/shared/components/CommentSection';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { HashtagPostsModal } from '@/shared/components/HashtagPostsModal';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { usePostComposerTarget } from '@/shared/hooks/usePostComposerTarget';
import { usePostsTabData } from '../usePostsTabData';
import { displayNameOf } from '@/shared/lib/displayName';

/**
 * The `/profile` page's Posts tab (PROFILE-2) — composer + the caller's own
 * posts, both fully real. Local `useState` for which post's comments are
 * open (unlike Home Feed's FEED-12, this isn't URL-routed — no `/profile`
 * route with a post-id param exists, and nothing requires this tab's comment
 * dialog to be a deep link). Hashtag click-through reuses `HashtagPostsModal`
 * exactly as Home Feed/Groups do, so a hashtag rendered in one of the
 * caller's own posts behaves identically everywhere it can be clicked.
 */
export function PostsTab({ i18nOverridePrefix }: { i18nOverridePrefix?: string }) {
  const t = useOverridableText('profilePage', i18nOverridePrefix);
  const user = useAuthStore((state) => state.user)!;
  const {
    data,
    activeSport,
    isLoading,
    isError,
    toggleLike,
    toggleLikeForPost,
    deletePost,
    createPost,
    isCreatingPost,
    isCreatePostError,
    createPostError,
    currentUserId,
    hasMorePosts,
    isFetchingMorePosts,
    fetchMorePosts,
    isLoadMorePostsError,
    retryPosts,
  } = usePostsTabData();
  // FEED-13 / FEED-16: the post's sport (the profile's sport pill) and place, as on Home Feed.
  const composerTarget = usePostComposerTarget(activeSport ?? 'all', Object.values(data.sportsByKey));

  const [activeCommentsPostId, setActiveCommentsPostId] = useState<string | null>(null);
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [isHashtagModalOpen, setIsHashtagModalOpen] = useState(false);

  const commentsData = useCommentsData(activeCommentsPostId ?? '', activeCommentsPostId !== null);
  const activeCommentsPostQuery = usePost(
    activeCommentsPostId ?? '',
    activeCommentsPostId !== null,
  );
  const { hideComments } = usePostErrorGuard(
    [activeCommentsPostQuery.error, commentsData.error],
    () => setActiveCommentsPostId(null),
  );
  const hashtagResultsData = useHashtagResultsData(activeHashtag, isHashtagModalOpen);

  const activeCommentsPost = activeCommentsPostQuery.data ?? null;
  // CLIENT-GL-50 part 2: who an `@` can tag. The post box makes a user post (friends), the comments follow the open post.
  const composerMentionSource = usePostMentionSource(null);
  const commentMentionSource = usePostMentionSource(activeCommentsPost?.groupId ?? null, activeCommentsPostId !== null);
  const activeCommentsPostSportKey =
    activeCommentsPost !== null ? sportKeyForId(activeCommentsPost.sportId) : undefined;
  const activeCommentsPostSport =
    activeCommentsPostSportKey !== undefined
      ? (data.sportsByKey[activeCommentsPostSportKey] ?? null)
      : null;

  const openComments = (postId: string) => setActiveCommentsPostId(postId);
  const closeComments = () => setActiveCommentsPostId(null);

  const openHashtag = (tag: string) => {
    setActiveHashtag(tag);
    setIsHashtagModalOpen(true);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <CreatePostForm
        currentUser={{
          firstName: user.firstName,
          fullName: displayNameOf(user),
          avatarUrl: user.avatarUrl,
        }}
        onSubmit={(content, { mediaIds }) => {
          createPost(content, composerTarget.buildTarget(), mediaIds);
          composerTarget.reset();
        }}
        sportPicker={composerTarget.sportPicker}
        communityPicker={composerTarget.communityPicker}
        isSubmitting={isCreatingPost}
        onLocationClick={() => {}}
        onTagSportClick={() => {}}
        isError={isCreatePostError}
        errorText={getCodedErrorMessage(createPostError)}
        mentionSource={composerMentionSource}
      />
      <Feed
        posts={data.posts}
        // 'all' here is Feed's own generic prop contract (shared with Home Feed/Groups, where it's
        // a real navigable state), never this page's — activeSport is only undefined in the
        // zero-sport-profile edge case, where there's nothing to filter by anyway.
        activeSport={activeSport ?? 'all'}
        sportsByKey={data.sportsByKey}
        currentUserId={currentUserId}
        onToggleLike={toggleLike}
        onHashtagClick={openHashtag}
        onDeletePost={deletePost}
        onOpenComments={openComments}
        hasMorePosts={hasMorePosts}
        isFetchingMorePosts={isFetchingMorePosts}
        onLoadMore={fetchMorePosts}
        isLoading={isLoading}
        isError={isError}
        onRetry={retryPosts}
        isLoadMoreError={isLoadMorePostsError}
        emptyMessage={t('posts.empty')}
        showSportBadge={false}
      />
      <CommentSection
        isOpen={activeCommentsPostId !== null && !hideComments}
        onClose={closeComments}
        currentUserId={currentUserId}
        currentUser={{ fullName: displayNameOf(user), avatarUrl: user.avatarUrl }}
        mentionSource={commentMentionSource}
        post={activeCommentsPost}
        sport={activeCommentsPostSport}
        isPostLoading={activeCommentsPostQuery.isLoading}
        isPostError={activeCommentsPostQuery.isError}
        comments={commentsData.data}
        isLoading={commentsData.isLoading}
        isError={commentsData.isError}
        hasMore={commentsData.hasMore}
        isFetchingMore={commentsData.isFetchingMore}
        onFetchMore={commentsData.fetchMore}
        onAddComment={commentsData.addComment}
        onAddReply={commentsData.addReply}
        isPosting={commentsData.isPosting}
        onDeleteComment={commentsData.deleteComment}
        onToggleCommentLike={commentsData.toggleCommentLike}
        onTogglePostLike={() => {
          if (activeCommentsPost !== null) toggleLikeForPost(activeCommentsPost);
        }}
        onHashtagClick={(tag) => {
          closeComments();
          openHashtag(tag);
        }}
      />
      <HashtagPostsModal
        isOpen={isHashtagModalOpen}
        onClose={() => {
          setIsHashtagModalOpen(false);
          setActiveHashtag(null);
        }}
        tag={activeHashtag}
        posts={hashtagResultsData.data.posts}
        sportsByKey={data.sportsByKey}
        currentUserId={hashtagResultsData.currentUserId}
        onToggleLike={hashtagResultsData.toggleLike}
        onHashtagClick={(tag) => setActiveHashtag(tag)}
        onDeletePost={hashtagResultsData.deletePost}
        onOpenComments={(postId) => {
          setIsHashtagModalOpen(false);
          openComments(postId);
        }}
        hasMorePosts={hashtagResultsData.hasMorePosts}
        isFetchingMorePosts={hashtagResultsData.isFetchingMorePosts}
        onLoadMore={hashtagResultsData.fetchMorePosts}
        isLoading={hashtagResultsData.isLoading}
        isError={hashtagResultsData.isError}
        onRetry={hashtagResultsData.retryPosts}
        isLoadMoreError={hashtagResultsData.isLoadMorePostsError}
      />
    </div>
  );
}
