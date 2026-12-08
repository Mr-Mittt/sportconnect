package com.sportconnect.social.post.service

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.social.post.access.PostGate
import com.sportconnect.social.post.api.dto.CommentResponse
import com.sportconnect.social.post.api.dto.CommentType
import com.sportconnect.social.post.api.dto.CreateCommentRequest
import com.sportconnect.social.post.api.dto.PostType
import com.sportconnect.social.post.api.dto.SystemCode
import com.sportconnect.social.post.api.dto.SystemSessionCommentRequest
import com.sportconnect.social.post.entity.Comment
import com.sportconnect.social.post.entity.CommentLike
import com.sportconnect.social.post.entity.Post
import com.sportconnect.social.post.repository.CommentLikeRepository
import com.sportconnect.social.post.repository.CommentRepository
import com.sportconnect.social.post.repository.PostRepository
import com.sportconnect.user.api.dto.UserResponse
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserService
import org.springframework.data.domain.PageImpl
import org.springframework.data.domain.PageRequest
import org.springframework.data.redis.core.StringRedisTemplate
import org.springframework.data.redis.core.ValueOperations
import org.springframework.data.redis.core.ZSetOperations
import org.springframework.data.redis.core.script.RedisScript
import spock.lang.Specification
import spock.lang.Subject

import java.time.Instant

class CommentServiceImplSpec extends Specification {

    CommentRepository commentRepository = Mock()
    CommentLikeRepository commentLikeRepository = Mock()
    PostRepository postRepository = Mock()
    UserService userService = Mock()
    StringRedisTemplate stringRedisTemplate = Mock()
    ValueOperations<String, String> valueOps = Mock()
    ZSetOperations<String, String> zSetOps = Mock()
    ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules()
    PostGate postGate = Mock()
    PostOutboxWriter postOutboxWriter = Mock()
    UUID authorId = UUID.randomUUID()
    UUID ownerId = UUID.randomUUID()

    @Subject
    CommentServiceImpl commentService = new CommentServiceImpl(
            commentRepository,
            commentLikeRepository,
            postRepository,
            userService,
            stringRedisTemplate,
            objectMapper,
            postGate,
            postOutboxWriter
    )

    def setup() {
        stringRedisTemplate.opsForValue() >> valueOps
        stringRedisTemplate.opsForZSet() >> zSetOps
    }

    UUID userId = UUID.randomUUID()
    Long postId = 1L
    Long commentId = 1L

    def "createComment should create comment successfully"() {
        given: "a create comment request"
        def request = CreateCommentRequest.builder()
                .content("Test comment")
                .parentCommentId(null)
                .build()

        and: "a post"
        def post = Post.builder().id(postId).userId(ownerId).isActive(true).build()

        and: "a saved comment"
        def savedComment = Comment.builder()
                .id(commentId)
                .postId(postId)
                .userId(userId)
                .content(request.content)
                .parentCommentId(null)
                .isActive(true)
                .createdAt(Instant.now())
                .build()

        and: "a user"
        def user = UserSummaryResponse.builder()
                .id(userId)
                .fullName("Test User")
                .avatarUrl("https://lh3.googleusercontent.com/a/photo=s96-c")
                .build()

        when: "creating a comment"
        def result = commentService.createComment(postId, userId, request)

        then: "post exists"
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentRepository.save(_ as Comment) >> savedComment
        1 * stringRedisTemplate.execute(_ as RedisScript, ["post:" + postId + ":comments"])
        // B7: a root comment writes post.comment.created, whose audience the consumer resolves
        1 * postOutboxWriter.record("post.comment.created", { it.postId == postId && it.commentId == commentId && it.actorId == userId && it.postOwnerId == ownerId })
        // countByCommentId called once from mapToResponse, once from buildPreviewResponse in addToPreviewCache
        2 * commentLikeRepository.countByCommentId(commentId) >> 0L
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false
        // mapToResponse resolves the author via the batched getUserSummariesByIds (single-id list at this call
        // site); buildPreviewResponse (addToPreviewCache) still uses the single-item getUserById (different
        // method, real UserResponse — untouched by U18), so it needs its own fixture, not `user`.
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): user]
        1 * userService.getUserById(userId) >> UserResponse.builder().id(userId).firstName("Test").lastName("User")
                .avatarUrl("https://lh3.googleusercontent.com/a/photo=s96-c").build()
        // A36: the cached preview carries the author's avatar too
        1 * zSetOps.add("post:" + postId + ":comments:preview:v2", { String json -> json.contains("a/photo=s96-c") }, _)
        // a freshly created comment can never have replies yet — createComment passes an empty
        // replies map directly instead of querying
        0 * commentRepository.findByParentCommentIdAndIsActiveTrueOrderByCreatedAtAsc(_)
        0 * commentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc(_)

        and: "result is correct"
        result != null
        result.content == request.content
        result.postId == postId
        result.userId == userId
        result.userAvatarUrl == "https://lh3.googleusercontent.com/a/photo=s96-c"
    }

    def "createComment should throw NotFoundException when post does not exist"() {
        given: "a create comment request"
        def request = CreateCommentRequest.builder()
                .content("Test comment")
                .build()

        when: "trying to create comment on non-existent post"
        commentService.createComment(postId, userId, request)

        then: "post not found"
        1 * postRepository.findById(postId) >> Optional.empty()
        1 * postGate.require(null, userId, _, _, _, _) >> { throw new NotFoundException("Post not found") }

        and: "exception is thrown"
        thrown(NotFoundException)
    }

    def "createComment should throw ForbiddenException when caller cannot view the post"() {
        given: "a create comment request"
        def request = CreateCommentRequest.builder()
                .content("Test comment")
                .build()

        and: "a post the caller can't see"
        def post = Post.builder().id(postId).isActive(true).build()

        when: "trying to comment on a post outside the caller's access"
        commentService.createComment(postId, userId, request)

        then: "post exists but is not visible"
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> { throw new ForbiddenException("You don't have access to this post") }

        and: "exception is thrown"
        thrown(ForbiddenException)
    }

    def "createComment should create reply to parent comment"() {
        given: "a reply request"
        def parentCommentId = 5L
        def request = CreateCommentRequest.builder()
                .content("Reply comment")
                .parentCommentId(parentCommentId)
                .build()

        and: "a post"
        def post = Post.builder().id(postId).userId(ownerId).isActive(true).build()

        and: "a saved reply"
        def savedComment = Comment.builder()
                .id(commentId)
                .postId(postId)
                .userId(userId)
                .content(request.content)
                .parentCommentId(parentCommentId)
                .isActive(true)
                .createdAt(Instant.now())
                .build()

        and: "a user"
        def user = UserSummaryResponse.builder()
                .id(userId)
                .fullName("Test User")
                .build()

        when: "creating a reply"
        def result = commentService.createComment(postId, userId, request)

        then: "post and parent comment exist"
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        // SESSION-21 replaced existsById with findById here — the reply guard needs the parent's commentType
        1 * commentRepository.findById(parentCommentId) >> Optional.of(
                Comment.builder().id(parentCommentId).postId(postId).userId(authorId).isActive(true).build())
        1 * commentRepository.save(_ as Comment) >> savedComment
        1 * stringRedisTemplate.execute(_ as RedisScript, ["comment:" + parentCommentId + ":replies"])
        // B7: a reply writes only post.comment.replied, to the parent's author and the post owner (never post.comment.created)
        1 * postOutboxWriter.record("post.comment.replied", { it.postId == postId && it.commentId == commentId && it.parentCommentId == parentCommentId && it.actorId == userId && it.recipientUserIds == [authorId, ownerId] })
        0 * postOutboxWriter.record("post.comment.created", _)
        1 * commentLikeRepository.countByCommentId(commentId) >> 0L
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): user]
        0 * userService.getUserById(_)
        0 * commentRepository.findByParentCommentIdAndIsActiveTrueOrderByCreatedAtAsc(_)
        0 * commentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc(_)

        and: "result has parent comment id"
        result.parentCommentId == parentCommentId
    }

    def "createComment should throw NotFoundException when parent comment does not exist"() {
        given: "a reply request with non-existent parent"
        def parentCommentId = 999L
        def request = CreateCommentRequest.builder()
                .content("Reply comment")
                .parentCommentId(parentCommentId)
                .build()
        def post = Post.builder().id(postId).isActive(true).build()

        when: "trying to create reply"
        commentService.createComment(postId, userId, request)

        then: "post exists but parent comment not found"
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        // SESSION-21 replaced existsById with findById here — same not-found outcome
        1 * commentRepository.findById(parentCommentId) >> Optional.empty()

        and: "exception is thrown"
        def e = thrown(NotFoundException)
        e.errorCode == 'COMMENT_PARENT_NOT_FOUND'
    }

    def "a reply by the post owner notifies only the parent comment's author (B7)"() {
        given:
        def request = CreateCommentRequest.builder().content("thanks").parentCommentId(5L).build()
        def post = Post.builder().id(postId).userId(userId).isActive(true).build()
        def saved = Comment.builder().id(commentId).postId(postId).userId(userId).content("thanks").parentCommentId(5L)
                .isActive(true).createdAt(Instant.now()).build()

        when:
        commentService.createComment(postId, userId, request)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentRepository.findById(5L) >> Optional.of(Comment.builder().id(5L).postId(postId).userId(authorId).isActive(true).build())
        1 * commentRepository.save(_ as Comment) >> saved
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): UserSummaryResponse.builder().id(userId).fullName("Owner").build()]
        1 * postOutboxWriter.record("post.comment.replied", { it.recipientUserIds == [authorId] })
    }

    def "a reply nobody else needs to hear about writes no event (B7)"() {
        given: "the commenter replies to their own comment on their own post"
        def request = CreateCommentRequest.builder().content("edit: also").parentCommentId(5L).build()
        def post = Post.builder().id(postId).userId(userId).isActive(true).build()
        def saved = Comment.builder().id(commentId).postId(postId).userId(userId).content("edit: also").parentCommentId(5L)
                .isActive(true).createdAt(Instant.now()).build()

        when:
        commentService.createComment(postId, userId, request)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentRepository.findById(5L) >> Optional.of(Comment.builder().id(5L).postId(postId).userId(userId).isActive(true).build())
        1 * commentRepository.save(_ as Comment) >> saved
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): UserSummaryResponse.builder().id(userId).fullName("Owner").build()]
        0 * postOutboxWriter.record(*_)
    }

    def "a comment on a GROUP_SYSTEM post writes no event (B7)"() {
        given:
        def request = CreateCommentRequest.builder().content("welcome!").build()
        def post = Post.builder().id(postId).userId(ownerId).postType(PostType.GROUP_SYSTEM).isActive(true).build()
        def saved = Comment.builder().id(commentId).postId(postId).userId(userId).content("welcome!")
                .isActive(true).createdAt(Instant.now()).build()

        when:
        commentService.createComment(postId, userId, request)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentRepository.save(_ as Comment) >> saved
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): UserSummaryResponse.builder().id(userId).fullName("Test").build()]
        1 * userService.getUserById(userId) >> UserResponse.builder().id(userId).firstName("Test").lastName("User").build()
        0 * postOutboxWriter.record(*_)
    }

    def "liking or unliking one's own comment writes no event (B7)"() {
        given:
        def comment = Comment.builder().id(commentId).postId(postId).userId(userId).isActive(true).build()
        def post = Post.builder().id(postId).userId(ownerId).isActive(true).build()

        when:
        commentService.likeComment(commentId, userId)
        commentService.unlikeComment(commentId, userId)

        then:
        2 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        2 * postRepository.findById(postId) >> Optional.of(post)
        2 * postGate.require(post, userId, _, _, _, _) >> post
        2 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >>> [false, true]
        1 * commentLikeRepository.save(_ as CommentLike) >> new CommentLike()
        1 * commentLikeRepository.deleteByCommentIdAndUserId(commentId, userId)
        0 * postOutboxWriter.record(*_)
    }

    def "getPostComments should return paginated comments"() {
        given: "an active post"
        def post = Post.builder().id(postId).isActive(true).build()

        and: "post comments"
        def comment = Comment.builder()
                .id(commentId)
                .postId(postId)
                .userId(userId)
                .content("Test comment")
                .parentCommentId(null)
                .isActive(true)
                .createdAt(Instant.now())
                .build()

        def pageable = PageRequest.of(0, 20)
        def page = new PageImpl<>([comment])

        and: "a user"
        def user = UserSummaryResponse.builder()
                .id(userId)
                .fullName("Test User")
                .build()

        when: "getting post comments"
        def result = commentService.getPostComments(postId, userId, pageable)

        then: "post is active"
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post

        and: "comments are retrieved"
        1 * commentRepository.findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId, pageable) >> page
        1 * commentLikeRepository.countByCommentId(commentId) >> 3L
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> true
        1 * commentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc([commentId]) >> []
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): user]

        and: "result is correct"
        result.content.size() == 1
        result.content[0].likeCount == 3L
        result.content[0].replyCount == 0L
        result.content[0].isLikedByCurrentUser == true
    }

    def "a signed-in caller's comments page is clamped to 50, keeping the page number and the sort (B11)"() {
        given:
        def post = Post.builder().id(postId).isActive(true).build()
        def requested = PageRequest.of(2, size, org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "createdAt"))

        when:
        commentService.getPostComments(postId, userId, requested)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentRepository.findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId,
                { org.springframework.data.domain.Pageable p -> p.pageNumber == 2 && p.pageSize == expected && p.sort == requested.sort }) >> new PageImpl<>([])

        where:
        size | expected
        1000 | 50
        51   | 50
        50   | 50
        20   | 20
    }

    def "a signed-out caller gets the newest 10 comments at most, on the first page only (B11)"() {
        given:
        def post = Post.builder().id(postId).isActive(true).build()
        def requested = PageRequest.of(0, size, org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "createdAt"))

        when:
        commentService.getPostComments(postId, null, requested)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, null, _, _, _, _) >> post
        1 * commentRepository.findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId,
                { org.springframework.data.domain.Pageable p -> p.pageNumber == 0 && p.pageSize == expected && p.sort == requested.sort }) >> new PageImpl<>([])

        where:
        size | expected
        1000 | 10
        50   | 10
        11   | 10
        10   | 10
        5    | 5
    }

    def "a signed-out caller asking for a later page gets an empty page and nothing is read (B11)"() {
        given:
        def post = Post.builder().id(postId).isActive(true).build()

        when:
        def result = commentService.getPostComments(postId, null, PageRequest.of(1, 10))

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, null, _, _, _, _) >> post
        0 * commentRepository._
        result.content.isEmpty()
        !result.hasNext()
    }

    def "getPostComments should throw NotFoundException when post is soft-deleted"() {
        given: "a pageable"
        def pageable = PageRequest.of(0, 20)

        when: "getting comments for a soft-deleted post"
        commentService.getPostComments(postId, userId, pageable)

        then: "post not found as active"
        1 * postRepository.findById(postId) >> Optional.empty()
        1 * postGate.require(null, userId, _, _, _, _) >> { throw new NotFoundException("Post not found") }

        and: "exception is thrown"
        thrown(NotFoundException)
    }

    def "getPostComments should throw ForbiddenException when caller cannot view the post"() {
        given: "a pageable and a post the caller can't see"
        def pageable = PageRequest.of(0, 20)
        def post = Post.builder().id(postId).isActive(true).build()

        when: "getting comments outside the caller's access"
        commentService.getPostComments(postId, userId, pageable)

        then: "post exists but is not visible"
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> { throw new ForbiddenException("You don't have access to this post") }

        and: "exception is thrown"
        thrown(ForbiddenException)
    }

    def "deleteComment should soft delete comment when user is owner"() {
        given: "an active comment"
        def comment = Comment.builder()
                .id(commentId)
                .postId(postId)
                .userId(userId)
                .content("Test comment")
                .isActive(true)
                .build()

        when: "deleting the comment"
        commentService.deleteComment(commentId, userId)

        then: "comment is soft deleted"
        1 * commentRepository.findById(commentId) >> Optional.of(comment)
        1 * commentRepository.save({ Comment c -> !c.isActive }) >> comment
        1 * stringRedisTemplate.execute(_ as RedisScript, ["post:" + postId + ":comments"])
    }

    def "deleteComment should throw NotFoundException when comment not found"() {
        when: "trying to delete non-existent comment"
        commentService.deleteComment(commentId, userId)

        then: "comment not found"
        1 * commentRepository.findById(commentId) >> Optional.empty()

        and: "exception is thrown"
        def e = thrown(NotFoundException)
        e.errorCode == 'COMMENT_NOT_FOUND'
    }

    def "deleteComment should throw BadRequestException when user is not owner"() {
        given: "a comment owned by another user"
        def otherUserId = UUID.randomUUID()
        def comment = Comment.builder()
                .id(commentId)
                .postId(postId)
                .userId(otherUserId)
                .content("Test comment")
                .build()

        when: "trying to delete the comment"
        commentService.deleteComment(commentId, userId)

        then: "comment is found"
        1 * commentRepository.findById(commentId) >> Optional.of(comment)

        and: "exception is thrown"
        def e = thrown(ForbiddenException)
        e.errorCode == 'COMMENT_DELETE_FORBIDDEN'
    }

    def "likeComment should create like when not already liked"() {
        given: "an active comment on a visible post"
        def comment = Comment.builder().id(commentId).postId(postId).userId(authorId).isActive(true).build()
        def post = Post.builder().id(postId).isActive(true).build()

        when: "liking a comment"
        commentService.likeComment(commentId, userId)

        then: "like is created"
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false
        1 * commentLikeRepository.save(_ as CommentLike) >> new CommentLike()
        1 * stringRedisTemplate.execute(_ as RedisScript, ["comment:" + commentId + ":likes"])
        1 * postOutboxWriter.record("post.comment_like.created", { it.postId == postId && it.commentId == commentId && it.actorId == userId && it.recipientUserId == authorId })
    }

    def "likeComment should throw NotFoundException when comment does not exist"() {
        when: "trying to like non-existent comment"
        commentService.likeComment(commentId, userId)

        then: "comment not found"
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.empty()

        and: "exception is thrown"
        def e = thrown(NotFoundException)
        e.errorCode == 'COMMENT_NOT_FOUND'
    }

    def "likeComment should throw ForbiddenException when caller cannot view the parent post"() {
        given: "an active comment on a post the caller can't see"
        def comment = Comment.builder().id(commentId).postId(postId).isActive(true).build()
        def post = Post.builder().id(postId).isActive(true).build()

        when: "trying to like the comment"
        commentService.likeComment(commentId, userId)

        then: "comment exists but its post is not visible"
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> { throw new ForbiddenException("You don't have access to this post") }

        and: "exception is thrown"
        thrown(ForbiddenException)
    }

    def "likeComment should throw BadRequestException when already liked"() {
        given: "an active comment on a visible post"
        def comment = Comment.builder().id(commentId).postId(postId).isActive(true).build()
        def post = Post.builder().id(postId).isActive(true).build()

        when: "trying to like an already liked comment"
        commentService.likeComment(commentId, userId)

        then: "comment exists and is already liked"
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> true

        and: "exception is thrown"
        def e = thrown(ConflictException)
        e.errorCode == 'COMMENT_ALREADY_LIKED'
    }

    def "unlikeComment should remove like when liked"() {
        given: "an active comment on a visible post"
        def comment = Comment.builder().id(commentId).postId(postId).userId(authorId).isActive(true).build()
        def post = Post.builder().id(postId).isActive(true).build()

        when: "unliking a comment"
        commentService.unlikeComment(commentId, userId)

        then: "like is removed"
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> true
        1 * commentLikeRepository.deleteByCommentIdAndUserId(commentId, userId)
        1 * stringRedisTemplate.execute(_ as RedisScript, ["comment:" + commentId + ":likes"])
        1 * postOutboxWriter.record("post.comment_like.removed", { it.postId == postId && it.commentId == commentId && it.actorId == userId && it.recipientUserId == authorId })
    }

    def "unlikeComment should throw NotFoundException when comment does not exist"() {
        when: "trying to unlike a non-existent comment"
        commentService.unlikeComment(commentId, userId)

        then: "comment not found"
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.empty()

        and: "exception is thrown"
        def e = thrown(NotFoundException)
        e.errorCode == 'COMMENT_NOT_FOUND'
    }

    def "unlikeComment should throw BadRequestException when not liked"() {
        given: "an active comment on a visible post"
        def comment = Comment.builder().id(commentId).postId(postId).isActive(true).build()
        def post = Post.builder().id(postId).isActive(true).build()

        when: "trying to unlike a comment that wasn't liked"
        commentService.unlikeComment(commentId, userId)

        then: "comment is not liked"
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false

        and: "exception is thrown"
        def e = thrown(ConflictException)
        e.errorCode == 'COMMENT_NOT_LIKED'
    }

    def "getPostComments should include nested replies, batched not per-comment"() {
        given: "a root comment with one reply"
        def pageable = PageRequest.of(0, 20)
        def post = Post.builder().id(postId).isActive(true).build()

        def parentComment = Comment.builder()
                .id(1L)
                .postId(postId)
                .userId(userId)
                .content("Parent comment")
                .parentCommentId(null)
                .isActive(true)
                .createdAt(Instant.now())
                .build()

        def replyComment = Comment.builder()
                .id(2L)
                .postId(postId)
                .userId(userId)
                .content("Reply comment")
                .parentCommentId(1L)
                .isActive(true)
                .createdAt(Instant.now())
                .build()

        and: "a user"
        def user = UserSummaryResponse.builder()
                .id(userId)
                .fullName("Test User")
                .avatarUrl("https://lh3.googleusercontent.com/a/photo=s96-c")
                .build()

        when: "getting post comments"
        def result = commentService.getPostComments(postId, userId, pageable)

        then: "post is active, root comments and their replies are each fetched once for the whole page"
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentRepository.findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId, pageable) >> new PageImpl<>([parentComment])
        1 * commentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc([1L]) >> [replyComment]
        // both parent and reply are authored by the same user here — one batched call covers both
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): user]
        1 * commentLikeRepository.countByCommentId(1L) >> 0L
        1 * commentLikeRepository.existsByCommentIdAndUserId(1L, userId) >> false
        1 * commentLikeRepository.countByCommentId(2L) >> 0L
        1 * commentLikeRepository.existsByCommentIdAndUserId(2L, userId) >> false

        and: "result includes the nested reply"
        result.content.size() == 1
        result.content[0].replies.size() == 1
        result.content[0].replies[0].content == "Reply comment"

        and: "the author's avatar is on the comment and on its reply"
        result.content[0].userAvatarUrl == "https://lh3.googleusercontent.com/a/photo=s96-c"
        result.content[0].replies[0].userAvatarUrl == "https://lh3.googleusercontent.com/a/photo=s96-c"
    }

    def "mapToResponse reads replyCount from Redis when cached"() {
        given: "a comment with cached reply count"
        def pageable = PageRequest.of(0, 20)
        def post = Post.builder().id(postId).isActive(true).build()
        def comment = Comment.builder()
                .id(commentId)
                .postId(postId)
                .userId(userId)
                .content("Test comment")
                .parentCommentId(null)
                .isActive(true)
                .createdAt(Instant.now())
                .build()
        def user = UserSummaryResponse.builder().id(userId).fullName("Test User").build()

        when:
        def result = commentService.getPostComments(postId, userId, pageable)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentRepository.findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId, pageable) >> new PageImpl<>([comment])
        valueOps.get("comment:" + commentId + ":likes") >> "4"
        valueOps.get("comment:" + commentId + ":replies") >> "6"
        0 * commentLikeRepository.countByCommentId(_)
        0 * commentRepository.countByParentCommentIdAndIsActiveTrue(_)
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false
        1 * commentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc([commentId]) >> []
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): user]
        result.content[0].likeCount == 4L
        result.content[0].replyCount == 6L
    }

    def "getPostComments falls back to Unknown User when the comment author no longer exists"() {
        given: "an active post and a comment authored by a since-deleted user"
        def pageable = PageRequest.of(0, 20)
        def post = Post.builder().id(postId).isActive(true).build()
        def comment = Comment.builder()
                .id(commentId)
                .postId(postId)
                .userId(userId)
                .content("Test comment")
                .parentCommentId(null)
                .isActive(true)
                .createdAt(Instant.now())
                .build()

        when: "getting post comments"
        def result = commentService.getPostComments(postId, userId, pageable)

        then: "post is active"
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post

        and: "comments are retrieved, but the author id resolves to nothing (deleted/missing user)"
        1 * commentRepository.findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId, pageable) >> new PageImpl<>([comment])
        1 * commentLikeRepository.countByCommentId(commentId) >> 0L
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false
        1 * commentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc([commentId]) >> []
        // getUsersByIds never throws — a missing id is simply absent from the returned map
        1 * userService.getUserSummariesByIds([userId]) >> [:]

        and: "the fallback name is used instead of a 500"
        result.content[0].userFullName == "Unknown User"
    }

    // ── SESSION-10/A17 bypass methods — skip PostGate entirely ─────────────────

    def "createSessionComment bypasses PostGate, only checks the post is an active SESSION_POST"() {
        given:
        def request = CreateCommentRequest.builder().content("see you there").build()
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()
        def savedComment = Comment.builder().id(commentId).postId(postId).userId(userId)
                .content(request.content).isActive(true).createdAt(Instant.now()).build()
        def user = UserSummaryResponse.builder().id(userId).fullName("Test User").build()

        when:
        def result = commentService.createSessionComment(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        1 * commentRepository.save(_ as Comment) >> savedComment
        // countByCommentId called once from mapToResponse, once from buildPreviewResponse in addToPreviewCache
        2 * commentLikeRepository.countByCommentId(commentId) >> 0L
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): user]
        1 * userService.getUserById(userId) >> UserResponse.builder().id(userId).firstName("Test").lastName("User").build()
        result.content == request.content
        0 * postOutboxWriter.record(*_)
    }

    def "createSessionComment throws NotFoundException when the post doesn't exist"() {
        given:
        def request = CreateCommentRequest.builder().content("x").build()

        when:
        commentService.createSessionComment(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.empty()
        0 * postGate._
        def e = thrown(NotFoundException)
        e.errorCode == 'POST_NOT_FOUND'
    }

    def "createSessionComment throws NotFoundException when the post exists but isn't a SESSION_POST"() {
        given: "an otherwise-valid active post of a different type"
        def request = CreateCommentRequest.builder().content("x").build()
        def post = Post.builder().id(postId).postType(PostType.USER_FEED).isActive(true).build()

        when:
        commentService.createSessionComment(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        0 * commentRepository.save(_)
        def e = thrown(NotFoundException)
        e.errorCode == 'POST_NOT_FOUND'
    }

    def "getSessionPostComments bypasses PostGate, only checks the post is an active SESSION_POST"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()
        def comment = Comment.builder().id(commentId).postId(postId).userId(userId)
                .content("hi").isActive(true).createdAt(Instant.now()).build()
        def user = UserSummaryResponse.builder().id(userId).fullName("Test User").build()

        when:
        def result = commentService.getSessionPostComments(postId, userId, pageable)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        1 * commentRepository.findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId, pageable) >> new PageImpl<>([comment])
        1 * commentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc([commentId]) >> []
        1 * commentLikeRepository.countByCommentId(commentId) >> 0L
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): user]
        result.content.size() == 1
    }

    def "getSessionPostComments throws NotFoundException when the post exists but isn't a SESSION_POST"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def post = Post.builder().id(postId).postType(PostType.GROUP_POST).isActive(true).build()

        when:
        commentService.getSessionPostComments(postId, userId, pageable)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        0 * commentRepository._
        def e = thrown(NotFoundException)
        e.errorCode == 'POST_NOT_FOUND'
    }

    def "likeSessionComment bypasses PostGate, only checks the comment belongs to the given SESSION_POST"() {
        given:
        def comment = Comment.builder().id(commentId).postId(postId).userId(authorId).isActive(true).build()
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()

        when:
        def returned = commentService.likeSessionComment(postId, commentId, userId)

        then:
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false
        1 * commentLikeRepository.save(_ as CommentLike) >> new CommentLike()
        0 * postOutboxWriter.record(*_)
        returned == authorId
    }

    def "likeSessionComment throws NotFoundException when the parent post doesn't exist"() {
        given:
        def comment = Comment.builder().id(commentId).postId(postId).isActive(true).build()

        when:
        commentService.likeSessionComment(postId, commentId, userId)

        then:
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.empty()
        0 * postGate._
        thrown(NotFoundException)
    }

    def "likeSessionComment throws NotFoundException when the comment belongs to a different post (cross-session IDOR)"() {
        given: "a caller authorized against postId, but commentId actually belongs to some other post"
        def otherPostId = 999L
        def comment = Comment.builder().id(commentId).postId(otherPostId).isActive(true).build()

        when:
        commentService.likeSessionComment(postId, commentId, userId)

        then:
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        0 * postRepository._
        0 * postGate._
        0 * commentLikeRepository._
        def e = thrown(NotFoundException)
        e.errorCode == 'COMMENT_NOT_FOUND'
    }

    def "unlikeSessionComment bypasses PostGate, only checks the comment belongs to the given SESSION_POST"() {
        given:
        def comment = Comment.builder().id(commentId).postId(postId).userId(authorId).isActive(true).build()
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()

        when:
        def returned = commentService.unlikeSessionComment(postId, commentId, userId)

        then:
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> true
        1 * commentLikeRepository.deleteByCommentIdAndUserId(commentId, userId)
        0 * postOutboxWriter.record(*_)
        returned == authorId
    }

    def "unlikeSessionComment throws NotFoundException when the comment belongs to a different post (cross-session IDOR)"() {
        given:
        def otherPostId = 999L
        def comment = Comment.builder().id(commentId).postId(otherPostId).isActive(true).build()

        when:
        commentService.unlikeSessionComment(postId, commentId, userId)

        then:
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(comment)
        0 * postRepository._
        0 * postGate._
        0 * commentLikeRepository._
        def e = thrown(NotFoundException)
        e.errorCode == 'COMMENT_NOT_FOUND'
    }

    // ── SESSION-21 system comments ────────────────────────────────────────────

    def "createSystemSessionComment writes a SESSION_SYSTEM row authored by the given user"() {
        given: "a session anchor post, and an author who is the session's creator (not the participant the entry is about)"
        def sessionCreatorId = UUID.randomUUID()
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()
        Comment saved = null

        when:
        commentService.createSystemSessionComment(postId, sessionCreatorId, "Alice Nguyen joined the session",
                SystemCode.SESSION_JOINED, [name: "Alice Nguyen"])

        then: "the SESSION_POST precheck runs batched, PostGate is never consulted"
        1 * postRepository.findByIdInAndIsActiveTrue([postId]) >> [post]
        0 * postGate._

        and: "one row, typed SESSION_SYSTEM"
        1 * commentRepository.saveAll(_ as List) >> { List args -> saved = args[0][0]; args[0] }
        saved.postId == postId
        saved.userId == sessionCreatorId
        saved.commentType == CommentType.SESSION_SYSTEM
        saved.content == "Alice Nguyen joined the session"

        and: "SESSION-GL-63: the code and its params are stored next to the English fallback"
        saved.systemCode == SystemCode.SESSION_JOINED
        saved.systemParams == [name: "Alice Nguyen"]

        and: "no preview-cache write and no last-interaction bump — both deliberate, see the method's Javadoc"
        0 * zSetOps._
        0 * postRepository.updateLastInteractionAt(_, _)
        0 * userService._
    }

    def "createSystemSessionComments writes the whole batch with one validation query and one saveAll"() {
        given: "three sessions starting in the same pass"
        def postIds = [10L, 11L, 12L]
        def creators = [UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID()]
        def posts = postIds.collect { Post.builder().id(it).postType(PostType.SESSION_POST).isActive(true).build() }
        def requests = [0, 1, 2].collect {
            SystemSessionCommentRequest.builder()
                    .postId(postIds[it]).authorUserId(creators[it]).content("The session has started").build()
        }
        List<Comment> saved = null

        when:
        commentService.createSystemSessionComments(requests)

        then: "exactly one validation query for all three — not one per session"
        1 * postRepository.findByIdInAndIsActiveTrue(postIds) >> posts
        1 * commentRepository.saveAll(_ as List) >> { List args -> saved = args[0]; args[0] }
        saved.size() == 3
        saved.every { it.commentType == CommentType.SESSION_SYSTEM }
        saved*.postId == postIds
        saved*.userId == creators
    }

    def "createSystemSessionComments stores each request's own code and params (SESSION-GL-63)"() {
        given:
        def post = Post.builder().id(10L).postType(PostType.SESSION_POST).isActive(true).build()
        def author = UUID.randomUUID()
        def requests = [
                SystemSessionCommentRequest.builder().postId(10L).authorUserId(author).content("Alex has updated the result")
                        .systemCode(SystemCode.SESSION_RECORDS_UPDATED).systemParams([name: "Alex"]).build(),
                SystemSessionCommentRequest.builder().postId(10L).authorUserId(author).content("The session has started")
                        .systemCode(SystemCode.SESSION_STARTED).build(),
                SystemSessionCommentRequest.builder().postId(10L).authorUserId(author).content("Old style entry").build(),
        ]
        List<Comment> saved = null

        when:
        commentService.createSystemSessionComments(requests)

        then:
        1 * postRepository.findByIdInAndIsActiveTrue([10L]) >> [post]
        1 * commentRepository.saveAll(_ as List) >> { List args -> saved = args[0]; args[0] }
        saved*.systemCode == [SystemCode.SESSION_RECORDS_UPDATED, SystemCode.SESSION_STARTED, null]
        saved[0].systemParams == [name: "Alex"]
        saved[1].systemParams == null
        saved[2].systemParams == null
    }

    def "a system comment comes back with its code and params, a user's comment with none (SESSION-GL-63)"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def post = Post.builder().id(postId).isActive(true).build()
        def system = Comment.builder().id(commentId).postId(postId).userId(userId).content("Alex has updated the result")
                .commentType(CommentType.SESSION_SYSTEM).systemCode(SystemCode.SESSION_RECORDS_UPDATED).systemParams([name: "Alex"])
                .isActive(true).createdAt(Instant.now()).build()
        def user = Comment.builder().id(commentId + 1).postId(postId).userId(userId).content("hello")
                .isActive(true).createdAt(Instant.now()).build()

        when:
        def result = commentService.getPostComments(postId, userId, pageable)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * commentRepository.findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId, pageable) >> new PageImpl<>([system, user])
        _ * commentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc(_) >> []
        _ * userService.getUserSummariesByIds(_) >> [(userId): UserSummaryResponse.builder().id(userId).fullName("U").build()]
        result.content[0].systemCode == SystemCode.SESSION_RECORDS_UPDATED
        result.content[0].systemParams == [name: "Alex"]
        result.content[1].systemCode == null
        result.content[1].systemParams == null
    }

    def "createSystemSessionComments is a no-op on an empty batch"() {
        when:
        commentService.createSystemSessionComments([])

        then:
        0 * postRepository._
        0 * commentRepository._
        0 * stringRedisTemplate._
    }

    def "createSystemSessionComments increments the count once per row, not once per distinct post"() {
        given: "a join and a leave landing on the same session in one batch"
        def creatorId = UUID.randomUUID()
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()
        def requests = ["Alice Nguyen joined the session", "Alice Nguyen left the session"].collect {
            SystemSessionCommentRequest.builder().postId(postId).authorUserId(creatorId).content(it).build()
        }

        when:
        commentService.createSystemSessionComments(requests)

        then: "the post is validated once (distinct), but the count moves twice"
        1 * postRepository.findByIdInAndIsActiveTrue([postId]) >> [post]
        1 * commentRepository.saveAll(_ as List) >> { List args -> args[0] }
        2 * stringRedisTemplate.execute(_ as RedisScript, _ as List)
    }

    def "createSystemSessionComments rejects the whole batch when any post is not an active SESSION_POST"() {
        given: "one valid session anchor and one post of the wrong type"
        def requests = [1L, 2L].collect {
            SystemSessionCommentRequest.builder().postId(it).authorUserId(userId).content("x").build()
        }
        def posts = [Post.builder().id(1L).postType(PostType.SESSION_POST).isActive(true).build(),
                     Post.builder().id(2L).postType(PostType.USER_FEED).isActive(true).build()]

        when:
        commentService.createSystemSessionComments(requests)

        then: "all-or-nothing — nothing is written"
        1 * postRepository.findByIdInAndIsActiveTrue([1L, 2L]) >> posts
        0 * commentRepository.saveAll(_)
        def e = thrown(NotFoundException)
        e.errorCode == 'POST_NOT_FOUND'
    }

    def "deleteComment refuses a system comment even for its nominal author"() {
        given: "the session creator, who is the row's user_id, tries to delete it"
        def sessionCreatorId = UUID.randomUUID()
        def systemComment = Comment.builder().id(commentId).postId(postId).userId(sessionCreatorId)
                .commentType(CommentType.SESSION_SYSTEM).content("Alice Nguyen left the session").isActive(true).build()

        when:
        commentService.deleteComment(commentId, sessionCreatorId)

        then:
        1 * commentRepository.findById(commentId) >> Optional.of(systemComment)
        0 * commentRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'COMMENT_SYSTEM_READONLY'
        e.errorParams == [action: 'delete']
    }

    def "createSessionComment refuses to reply to a system comment"() {
        given:
        def systemComment = Comment.builder().id(99L).postId(postId)
                .commentType(CommentType.SESSION_SYSTEM).isActive(true).build()
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()
        def request = CreateCommentRequest.builder().content("why?").parentCommentId(99L).build()

        when:
        commentService.createSessionComment(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * commentRepository.findById(99L) >> Optional.of(systemComment)
        0 * commentRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'COMMENT_SYSTEM_READONLY'
        e.errorParams == [action: 'reply']
    }

    def "session-proxy #method refuses a system comment"() {
        given:
        def systemComment = Comment.builder().id(commentId).postId(postId)
                .commentType(CommentType.SESSION_SYSTEM).isActive(true).build()
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()

        when:
        commentService."$method"(postId, commentId, userId)

        then:
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(systemComment)
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * commentLikeRepository.save(_)
        0 * commentLikeRepository.deleteByCommentIdAndUserId(_, _)
        def e = thrown(BadRequestException)
        e.errorCode == 'COMMENT_SYSTEM_READONLY'
        e.errorParams == [action: 'like']

        where:
        method << ["likeSessionComment", "unlikeSessionComment"]
    }

    def "public #method also refuses a system comment"() {
        given: "reached via /api/posts/comments/{id}/like rather than the session proxy"
        def systemComment = Comment.builder().id(commentId).postId(postId)
                .commentType(CommentType.SESSION_SYSTEM).isActive(true).build()
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()

        when:
        commentService."$method"(commentId, userId)

        then:
        1 * commentRepository.findByIdAndIsActiveTrue(commentId) >> Optional.of(systemComment)
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        0 * commentLikeRepository.save(_)
        0 * commentLikeRepository.deleteByCommentIdAndUserId(_, _)
        def e = thrown(BadRequestException)
        e.errorCode == 'COMMENT_SYSTEM_READONLY'
        e.errorParams == [action: 'like']

        where:
        method << ["likeComment", "unlikeComment"]
    }

    def "a normal user comment carries commentType USER in the response"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def post = Post.builder().id(postId).postType(PostType.SESSION_POST).isActive(true).build()
        def comment = Comment.builder().id(commentId).postId(postId).userId(userId)
                .content("hi").isActive(true).createdAt(Instant.now()).build()
        def user = UserSummaryResponse.builder().id(userId).fullName("Test User").build()

        when:
        def result = commentService.getSessionPostComments(postId, userId, pageable)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * commentRepository.findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId, pageable) >> new PageImpl<>([comment])
        1 * commentRepository.findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc([commentId]) >> []
        1 * commentLikeRepository.countByCommentId(commentId) >> 0L
        1 * commentLikeRepository.existsByCommentIdAndUserId(commentId, userId) >> false
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): user]
        result.content[0].commentType == CommentType.USER
    }
}
