package com.sportconnect.social.post.service

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.group.api.service.GroupService
import com.sportconnect.social.post.api.dto.PostMediaResponse
import com.sportconnect.reference.api.service.ReferenceService
import com.sportconnect.sport.api.service.UserSportProfileService
import com.sportconnect.social.post.access.PostGate
import com.sportconnect.social.post.api.dto.CreatePostRequest
import com.sportconnect.social.post.api.dto.SystemCode
import com.sportconnect.social.post.api.dto.PostType
import com.sportconnect.social.post.entity.Post
import com.sportconnect.social.post.entity.PostMedia
import com.sportconnect.social.post.entity.PostLike
import com.sportconnect.social.post.api.service.HashtagService
import com.sportconnect.social.post.repository.ActiveBroadcastTime
import com.sportconnect.social.post.repository.ActiveBroadcastContent
import com.sportconnect.social.post.repository.CommentRepository
import com.sportconnect.social.post.repository.PostHashtagRepository
import com.sportconnect.social.post.repository.PostLikeRepository
import com.sportconnect.social.post.repository.PostRepository
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserFriendService
import com.sportconnect.user.api.service.UserService
import org.springframework.data.domain.PageImpl
import org.springframework.data.domain.PageRequest
import org.springframework.data.redis.core.StringRedisTemplate
import org.springframework.data.redis.core.ValueOperations
import org.springframework.data.redis.core.ZSetOperations
import org.springframework.data.redis.core.script.RedisScript
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import spock.lang.Specification
import spock.lang.Subject

import java.time.Instant
import java.time.temporal.ChronoUnit

class PostServiceImplSpec extends Specification {

    PostRepository postRepository = Mock()
    PostLikeRepository postLikeRepository = Mock()
    CommentRepository commentRepository = Mock()
    PostHashtagRepository postHashtagRepository = Mock()
    GroupService groupService = Mock()
    UserFriendService userFriendService = Mock()
    UserService userService = Mock()
    HashtagService hashtagService = Mock()
    StringRedisTemplate stringRedisTemplate = Mock()
    ValueOperations<String, String> valueOps = Mock()
    ZSetOperations<String, String> zSetOps = Mock()
    ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules()
    PostGate postGate = Mock()
    ReferenceService referenceService = Mock()
    UserSportProfileService userSportProfileService = Mock()
    PostOutboxWriter postOutboxWriter = Mock()
    PostPictureService pictures = Mock()
    // B13: createPost and updatePost run their body in a TransactionTemplate; a mock manager makes it a plain call
    PlatformTransactionManager txManager = Mock()
    TransactionTemplate transactionTemplate = new TransactionTemplate(txManager)

    @Subject
    PostServiceImpl postService = new PostServiceImpl(postRepository, postLikeRepository, commentRepository, postHashtagRepository, groupService, userFriendService, userService, hashtagService, stringRedisTemplate, objectMapper, postGate, postOutboxWriter, referenceService, userSportProfileService, pictures, transactionTemplate)

    def setup() {
        stringRedisTemplate.opsForValue() >> valueOps
        stringRedisTemplate.opsForZSet() >> zSetOps
        zSetOps.reverseRange(_, _, _) >> []
        commentRepository.findTop3ByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(_) >> []
        hashtagService.getTagsForPost(_) >> []
        hashtagService.getTagsForPosts(_) >> [:]
        hashtagService.extractAndSaveHashtags(_, _) >> {}
        hashtagService.decrementHashtagsForPost(_) >> {}
        // Default: no author resolves — existing tests don't assert on this field, so they
        // keep passing unchanged with the "Unknown User" fallback (A9).
        userService.getUserSummariesByIds(_) >> [:]
        // B13: no pictures by default; the picture rules have their own spec (PostPictureServiceSpec)
        pictures.resolve(*_) >> [:]
        pictures.mediaIdsOf(_) >> { Post p -> p.media.findAll { it.mediaId != null }.collect { it.mediaId } }
    }

    UUID userId = UUID.randomUUID()
    Long postId = 1L
    Long groupId = 5L

    // ── helpers ──────────────────────────────────────────────────────────────

    private Post savedPost(PostType type = PostType.USER_FEED, Long gId = null) {
        Post.builder()
                .id(postId)
                .userId(userId)
                .groupId(gId)
                .postType(type)
                .content("content")
                .visibility("public")
                .media([])
                .hashtags([])
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build()
    }

    private void stubCounts() {
        postLikeRepository.countByPostId(postId) >> 0L
        commentRepository.countByPostIdAndIsActiveTrue(postId) >> 0L
        postLikeRepository.existsByPostIdAndUserId(postId, userId) >> false
    }

    // ── createPost — USER_FEED ────────────────────────────────────────────────

    def "createPost defaults to USER_FEED when postType is null"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Hello world")
                .build()

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * postRepository.save({ Post p -> p.postType == PostType.USER_FEED }) >> savedPost()
        stubCounts()
        result.postType == PostType.USER_FEED
    }

    def "createPost needs text or a picture: blank text with no picture is POST_CONTENT_REQUIRED and nothing is saved"() {
        given:
        def request = CreatePostRequest.builder().content(text).postType(PostType.USER_FEED).build()

        when:
        postService.createPost(userId, request)

        then:
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_CONTENT_REQUIRED'

        where:
        text << [null, '', '   ']
    }

    def "createPost with pictures and no text saves an empty string, not null"() {
        given:
        def request = CreatePostRequest.builder().content(null).postType(PostType.USER_FEED).build()
        pictures.validate(PostType.USER_FEED, request) >> [UUID.randomUUID()]

        when:
        postService.createPost(userId, request)

        then:
        1 * postRepository.save({ Post p -> p.content == '' }) >> savedPost()
        stubCounts()
    }

    def "createPost USER_FEED succeeds with no groupId"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Test post")
                .postType(PostType.USER_FEED)
                .visibility("public")
                .build()

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * postRepository.save(_ as Post) >> savedPost()
        stubCounts()
        result != null
        result.postType == PostType.USER_FEED
    }

    // ── B9: the sport and the community target of a new post ─────────────────

    private CreatePostRequest.CreatePostRequestBuilder targeted(Map overrides = [:]) {
        def b = CreatePostRequest.builder().content("Open court tonight").postType(PostType.USER_FEED)
                .visibility("public").sportId(1L).targetCountryId(10L).targetRegionId(3L)
        if (overrides.containsKey('visibility')) b.visibility(overrides.visibility as String)
        if (overrides.containsKey('sportId')) b.sportId(overrides.sportId as Long)
        if (overrides.containsKey('country')) b.targetCountryId(overrides.country as Long)
        if (overrides.containsKey('region')) b.targetRegionId(overrides.region as Long)
        if (overrides.containsKey('postType')) b.postType(overrides.postType as PostType)
        if (overrides.containsKey('groupId')) b.groupId(overrides.groupId as Long)
        return b
    }

    def "B9 a USER_FEED post that names a sport the author has no active profile for is refused"() {
        given:
        def request = CreatePostRequest.builder().content("x").sportId(7L).build()

        when:
        postService.createPost(userId, request)

        then:
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 7L) >> false
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_SPORT_PROFILE_REQUIRED'
        0 * postRepository.save(_)
    }

    def "B9 a sportless USER_FEED post needs no profile and is not checked"() {
        when:
        postService.createPost(userId, CreatePostRequest.builder().content("x").build())

        then:
        0 * userSportProfileService.hasActiveProfileForActiveSport(*_)
        0 * referenceService.requireValidSelection(*_)
        1 * postRepository.save(_ as Post) >> savedPost()
        stubCounts()
    }

    def "B9 a public sport-tagged post is stored with its country and region after the pair is validated"() {
        when:
        postService.createPost(userId, targeted().build())

        then:
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 1L) >> true
        1 * referenceService.requireValidSelection(10L, 3L)
        1 * postRepository.save({ Post p -> p.targetCountryId == 10L && p.targetRegionId == 3L }) >> savedPost()
        stubCounts()
    }

    def "B9 a country alone is allowed (aimed at the whole country)"() {
        when:
        postService.createPost(userId, targeted(region: null).build())

        then:
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 1L) >> true
        1 * referenceService.requireValidSelection(10L, null)
        1 * postRepository.save({ Post p -> p.targetCountryId == 10L && p.targetRegionId == null }) >> savedPost()
        stubCounts()
    }

    def "B9 a post with no target is stored with none (the server never fills one)"() {
        when:
        postService.createPost(userId, targeted(country: null, region: null).build())

        then:
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 1L) >> true
        0 * referenceService.requireValidSelection(*_)
        1 * postRepository.save({ Post p -> p.targetCountryId == null && p.targetRegionId == null }) >> savedPost()
        stubCounts()
    }

    def "B9 a target is refused on a #why post"() {
        when:
        postService.createPost(userId, request)

        then:
        _ * userSportProfileService.hasActiveProfileForActiveSport(*_) >> true
        _ * groupService.isGroupMember(*_) >> true
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_TARGET_NOT_ALLOWED'
        0 * referenceService.requireValidSelection(*_)
        0 * postRepository.save(_)

        where:
        why                | request
        'friends-only'     | targeted(visibility: 'friends').build()
        'private'          | targeted(visibility: 'private').build()
        'sportless'        | targeted(sportId: null).build()
        'GROUP_POST'       | targeted(postType: PostType.GROUP_POST, groupId: 5L).build()
    }

    def "B9 an invalid country/region pair is refused by the reference domain and nothing is saved"() {
        when:
        postService.createPost(userId, targeted().build())

        then:
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 1L) >> true
        1 * referenceService.requireValidSelection(10L, 3L) >> { throw new BadRequestException('REGION_UNKNOWN', 'bad', null) }
        def e = thrown(BadRequestException)
        e.errorCode == 'REGION_UNKNOWN'
        0 * postRepository.save(_)
    }

    def "B9 a region without its country is passed to the reference check, which refuses it"() {
        when:
        postService.createPost(userId, targeted(country: null).build())

        then:
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 1L) >> true
        1 * referenceService.requireValidSelection(null, 3L) >> { throw new BadRequestException('REGION_COUNTRY_REQUIRED', 'bad', null) }
        thrown(BadRequestException)
        0 * postRepository.save(_)
    }

    def "B9 updatePost checks the profile only when the sport changes"() {
        given:
        def post = Post.builder().id(postId).userId(userId).content("x").postType(PostType.USER_FEED).sportId(1L)
                .visibility("public").media([]).hashtags([]).createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when: 'the sport is unchanged'
        postService.updatePost(postId, userId, CreatePostRequest.builder().content("y").sportId(1L).build())

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        0 * userSportProfileService.hasActiveProfileForActiveSport(*_)
        1 * postRepository.save(_ as Post) >> post
        stubCounts()
    }

    def "B9 updatePost refuses a new sport the author has no profile for"() {
        given:
        def post = Post.builder().id(postId).userId(userId).content("x").postType(PostType.USER_FEED).sportId(1L)
                .visibility("public").media([]).hashtags([]).createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        postService.updatePost(postId, userId, CreatePostRequest.builder().content("y").sportId(9L).build())

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 9L) >> false
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_SPORT_PROFILE_REQUIRED'
        0 * postRepository.save(_)
    }

    // ── A9: userFullName/userAvatarUrl/shareCount ──────────────────────────────

    def "createPost resolves userFullName/userAvatarUrl from the batch-resolved author"() {
        given:
        def request = CreatePostRequest.builder().content("Hello world").build()
        def author = UserSummaryResponse.builder()
                .id(userId)
                .fullName("Jordan Lee")
                .avatarUrl("https://example.com/avatar.png")
                .build()

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * postRepository.save(_ as Post) >> savedPost()
        stubCounts()
        userService.getUserSummariesByIds([userId]) >> [(userId): author]
        result.userFullName == "Jordan Lee"
        result.userAvatarUrl == "https://example.com/avatar.png"
    }

    def "createPost falls back to Unknown User when the author is not found"() {
        given:
        def request = CreatePostRequest.builder().content("Hello world").build()

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * postRepository.save(_ as Post) >> savedPost()
        stubCounts()
        // setup()'s default userService.getUserSummariesByIds(_) >> [:] applies — no override needed
        result.userFullName == "Unknown User"
        result.userAvatarUrl == null
    }

    def "createPost defaults shareCount to 0, never null"() {
        given:
        def request = CreatePostRequest.builder().content("Hello world").build()

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * postRepository.save(_ as Post) >> savedPost()
        stubCounts()
        result.shareCount == 0L
    }

    def "createPost USER_FEED with groupId throws BadRequestException"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Bad request")
                .postType(PostType.USER_FEED)
                .groupId(groupId)
                .build()

        when:
        postService.createPost(userId, request)

        then:
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_GROUP_NOT_ALLOWED'
    }

    def "createPost rejects caller-supplied GROUP_SYSTEM postType"() {
        given: "a caller tries to self-author a system post (B9 spoofing guard)"
        def request = CreatePostRequest.builder()
                .content("fake system message")
                .postType(PostType.GROUP_SYSTEM)
                .groupId(groupId)
                .build()

        when:
        postService.createPost(userId, request)

        then:
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_TYPE_NOT_CREATABLE'
    }

    // ── createSystemPost (B9) ─────────────────────────────────────────────────

    def "createSystemPost creates a GROUP_SYSTEM post authored by the given user"() {
        when:
        postService.createSystemPost(groupId, userId, "Alice joined the group 👋",
                SystemCode.GROUP_MEMBER_JOINED, [name: "Alice"])

        then:
        1 * postRepository.save({
            Post p -> p.postType == PostType.GROUP_SYSTEM && p.groupId == groupId &&
                    p.userId == userId && p.content == "Alice joined the group 👋" &&
                    p.systemCode == SystemCode.GROUP_MEMBER_JOINED && p.systemParams == [name: "Alice"]
        })
    }

    // ── B28: a group post's sport is the group's ─────────────────────────────

    def "B28 createSystemPost stamps the group's sport"() {
        when:
        postService.createSystemPost(groupId, userId, "Alice joined the group", SystemCode.GROUP_MEMBER_JOINED, [name: "Alice"])

        then:
        1 * groupService.getGroupSportId(groupId) >> 7L
        1 * postRepository.save({ Post p -> p.postType == PostType.GROUP_SYSTEM && p.sportId == 7L })
    }

    def "B28 createSystemPost of a group with no sport stores no sport"() {
        when:
        postService.createSystemPost(groupId, userId, "x", SystemCode.GROUP_MEMBER_JOINED, [name: "A"])

        then:
        1 * groupService.getGroupSportId(groupId) >> null
        1 * postRepository.save({ Post p -> p.sportId == null })
    }

    def "B28 createPost #type takes the group's sport and ignores the one the request carries"() {
        given:
        def request = CreatePostRequest.builder().content("c").postType(type).groupId(groupId).sportId(9L).build()

        when:
        postService.createPost(userId, request)

        then:
        groupService.isGroupMember(groupId, userId) >> true
        groupService.canManagePosts(groupId, userId) >> true
        1 * groupService.getGroupSportId(groupId) >> 7L
        1 * postRepository.save({ Post p -> p.postType == type && p.sportId == 7L }) >> savedPost(type, groupId)
        stubCounts()

        where:
        type << [PostType.GROUP_POST, PostType.GROUP_BROADCAST]
    }

    def "B28 createPost USER_FEED still takes the request's sport and never asks the group"() {
        given:
        def request = CreatePostRequest.builder().content("c").sportId(9L).build()

        when:
        postService.createPost(userId, request)

        then:
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 9L) >> true
        0 * groupService.getGroupSportId(_)
        1 * postRepository.save({ Post p -> p.postType == PostType.USER_FEED && p.sportId == 9L }) >> savedPost()
        stubCounts()
    }

    def "B28 updatePost keeps a group post's stamped sport whatever the request carries"() {
        given:
        def post = savedPost(PostType.GROUP_POST, groupId)
        post.sportId = 7L

        when:
        postService.updatePost(postId, userId, CreatePostRequest.builder().content("edited").sportId(sent).build())

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        1 * postRepository.save({ Post p -> p.sportId == 7L && p.content == "edited" }) >> post
        stubCounts()

        where:
        sent << [null, 9L]
    }

    def "B28 updatePost still lets a USER_FEED post change its sport"() {
        given:
        def post = savedPost()
        post.sportId = 7L

        when:
        postService.updatePost(postId, userId, CreatePostRequest.builder().content("edited").sportId(9L).build())

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 9L) >> true
        1 * postRepository.save({ Post p -> p.sportId == 9L }) >> post
        stubCounts()
    }

    // ── SESSION-100: the announcement of a scheduled public session ───────────────────

    def "SESSION-100 createSessionAnnouncementPost stores a public post aimed at the region and sport, with the session id"() {
        when:
        def created = postService.createSessionAnnouncementPost(userId, 7L, 3L, 1L, 21L, "Friday hoops")

        then:
        1 * postRepository.existsBySourceSessionId(7L) >> false
        1 * postRepository.saveAndFlush({ Post p ->
            p.postType == PostType.SESSION_ANNOUNCEMENT && p.userId == userId && p.sportId == 3L && p.targetCountryId == 1L &&
                    p.targetRegionId == 21L && p.sourceSessionId == 7L && p.visibility == "public" && p.groupId == null &&
                    p.systemCode == SystemCode.SESSION_ANNOUNCED && p.systemParams == [sessionId: "7", title: "Friday hoops"]
        }) >> { args -> args[0] }
        created
    }

    def "SESSION-100 a session that already has its announcement gets no second post"() {
        when:
        def created = postService.createSessionAnnouncementPost(userId, 7L, 3L, 1L, 21L, "Friday hoops")

        then:
        1 * postRepository.existsBySourceSessionId(7L) >> true
        0 * postRepository.saveAndFlush(_)
        !created
    }

    def "SESSION-113 deactivateSessionAnnouncementPosts removes the announcements of the given sessions in one statement"() {
        when:
        def removed = postService.deactivateSessionAnnouncementPosts([7L, 8L])

        then:
        1 * postRepository.deactivateSessionAnnouncements([7L, 8L]) >> 2
        removed == 2
    }

    def "SESSION-113 deactivateSessionAnnouncementPosts with no ids touches nothing"() {
        when:
        def removed = postService.deactivateSessionAnnouncementPosts(ids)

        then:
        removed == 0
        0 * postRepository._

        where:
        ids << [null, []]
    }

    def "SESSION-100 createPost refuses a SESSION_ANNOUNCEMENT post"() {
        when:
        postService.createPost(userId, CreatePostRequest.builder().content("x").postType(PostType.SESSION_ANNOUNCEMENT).build())

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "POST_TYPE_NOT_CREATABLE"
        0 * postRepository.save(_)
    }

    def "SESSION-100 a SESSION_ANNOUNCEMENT post can be neither edited nor deleted, not even by its author"() {
        given:
        def post = savedPost(PostType.SESSION_ANNOUNCEMENT)

        when:
        postService.updatePost(postId, userId, CreatePostRequest.builder().content("edited").build())

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        thrown(BadRequestException)

        when:
        postService.deletePost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        thrown(BadRequestException)
        0 * postRepository.save(_)
    }

    // ── createSessionPost (SESSION-10/A17) ────────────────────────────────────

    def "createPost rejects caller-supplied SESSION_POST postType"() {
        given: "a caller tries to self-author a session post"
        def request = CreatePostRequest.builder()
                .content("fake session post")
                .postType(PostType.SESSION_POST)
                .build()

        when:
        postService.createPost(userId, request)

        then:
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_TYPE_NOT_CREATABLE'
    }

    def "createSessionPost creates a SESSION_POST authored by the given user, never groupId-scoped"() {
        when:
        def resultId = postService.createSessionPost(userId, "Session: Sunday badminton")

        then:
        1 * postRepository.save({
            Post p -> p.postType == PostType.SESSION_POST && p.groupId == null &&
                    p.userId == userId && p.content == "Session: Sunday badminton"
        }) >> savedPost(PostType.SESSION_POST)
        resultId == postId
    }

    // ── createPost — GROUP_POST ───────────────────────────────────────────────

    def "createPost GROUP_POST without groupId throws BadRequestException"() {
        given:
        def request = CreatePostRequest.builder()
                .content("No group")
                .postType(PostType.GROUP_POST)
                .build()

        when:
        postService.createPost(userId, request)

        then:
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_GROUP_ID_REQUIRED'
    }

    def "createPost GROUP_POST throws BadRequestException when user is not a member"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Group post")
                .postType(PostType.GROUP_POST)
                .groupId(groupId)
                .build()

        when:
        postService.createPost(userId, request)

        then:
        1 * groupService.isGroupMember(groupId, userId) >> false
        0 * postRepository.save(_)
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_GROUP_MEMBER_REQUIRED'
    }

    def "createPost GROUP_POST succeeds when user is a member"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Group post")
                .postType(PostType.GROUP_POST)
                .groupId(groupId)
                .build()

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * groupService.isGroupMember(groupId, userId) >> true
        1 * postRepository.save({ Post p -> p.postType == PostType.GROUP_POST && p.groupId == groupId }) >> savedPost(PostType.GROUP_POST, groupId)
        stubCounts()
        result.postType == PostType.GROUP_POST
        result.groupId == groupId
    }

    // ── createPost — GROUP_BROADCAST ──────────────────────────────────────────

    def "createPost GROUP_BROADCAST without groupId throws BadRequestException"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Broadcast no group")
                .postType(PostType.GROUP_BROADCAST)
                .build()

        when:
        postService.createPost(userId, request)

        then:
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_GROUP_ID_REQUIRED'
    }

    def "createPost GROUP_BROADCAST throws BadRequestException when user is not owner or admin"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Broadcast")
                .postType(PostType.GROUP_BROADCAST)
                .groupId(groupId)
                .build()

        when:
        postService.createPost(userId, request)

        then:
        1 * groupService.canManagePosts(groupId, userId) >> false
        0 * postRepository.save(_)
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_BROADCAST_ADMIN_REQUIRED'
    }

    def "createPost GROUP_BROADCAST succeeds when user is owner"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Broadcast by owner")
                .postType(PostType.GROUP_BROADCAST)
                .groupId(groupId)
                .build()

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.save({ Post p -> p.postType == PostType.GROUP_BROADCAST }) >> savedPost(PostType.GROUP_BROADCAST, groupId)
        stubCounts()
        result.postType == PostType.GROUP_BROADCAST
    }

    def "createPost GROUP_BROADCAST succeeds when user is admin"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Broadcast by admin")
                .postType(PostType.GROUP_BROADCAST)
                .groupId(groupId)
                .build()

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.save(_ as Post) >> savedPost(PostType.GROUP_BROADCAST, groupId)
        stubCounts()
        result.postType == PostType.GROUP_BROADCAST
    }

    def "createPost GROUP_BROADCAST throws BadRequestException when an active broadcast already exists"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Broadcast")
                .postType(PostType.GROUP_BROADCAST)
                .groupId(groupId)
                .build()

        when:
        postService.createPost(userId, request)

        then:
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.existsActiveGroupBroadcast(groupId) >> true
        0 * postRepository.save(_)
        def e = thrown(ConflictException)
        e.errorCode == 'POST_BROADCAST_ALREADY_ACTIVE'
    }

    def "createPost GROUP_BROADCAST defaults broadcastEndTime to now plus 24 hours when not provided"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Broadcast")
                .postType(PostType.GROUP_BROADCAST)
                .groupId(groupId)
                .build()

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.existsActiveGroupBroadcast(groupId) >> false
        1 * postRepository.save({ Post p ->
            p.broadcastEndTime.isAfter(Instant.now().plus(23, ChronoUnit.HOURS)) &&
            p.broadcastEndTime.isBefore(Instant.now().plus(25, ChronoUnit.HOURS))
        }) >> savedPost(PostType.GROUP_BROADCAST, groupId)
        stubCounts()
        result.postType == PostType.GROUP_BROADCAST
    }

    def "createPost GROUP_BROADCAST throws BadRequestException when broadcastEndTime is not in the future"() {
        given:
        def request = CreatePostRequest.builder()
                .content("Broadcast")
                .postType(PostType.GROUP_BROADCAST)
                .groupId(groupId)
                .broadcastEndTime(Instant.now())
                .build()

        when:
        postService.createPost(userId, request)

        then:
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.existsActiveGroupBroadcast(groupId) >> false
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_BROADCAST_END_TIME_PAST'
    }

    def "createPost GROUP_BROADCAST persists an explicit future broadcastEndTime"() {
        given:
        def futureTime = Instant.now().plus(2, ChronoUnit.HOURS)
        def request = CreatePostRequest.builder()
                .content("Broadcast")
                .postType(PostType.GROUP_BROADCAST)
                .groupId(groupId)
                .broadcastEndTime(futureTime)
                .build()
        def saved = savedPost(PostType.GROUP_BROADCAST, groupId)
        saved.broadcastEndTime = futureTime

        when:
        def result = postService.createPost(userId, request)

        then:
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.existsActiveGroupBroadcast(groupId) >> false
        1 * postRepository.save({ Post p -> p.broadcastEndTime == futureTime }) >> saved
        stubCounts()
        result.broadcastEndTime == futureTime
    }

    // ── getPostById ───────────────────────────────────────────────────────────

    def "getPostById returns the code and params of a GROUP_SYSTEM post, and none for an ordinary post (SESSION-GL-63)"() {
        given:
        def welcome = Post.builder().id(postId).userId(userId).postType(PostType.GROUP_SYSTEM).content("Alice joined the group 👋")
                .visibility("public").isActive(true).createdAt(java.time.Instant.now())
                .systemCode(SystemCode.GROUP_MEMBER_JOINED).systemParams([name: "Alice"]).build()
        def plain = savedPost()

        when:
        def coded = postService.getPostById(postId, userId)
        def ordinary = postService.getPostById(postId, userId)

        then:
        2 * postRepository.findById(postId) >>> [Optional.of(welcome), Optional.of(plain)]
        2 * postGate.require(_, userId, _, _, _, _) >>> [welcome, plain]
        coded.systemCode == SystemCode.GROUP_MEMBER_JOINED
        coded.systemParams == [name: "Alice"]
        ordinary.systemCode == null
        ordinary.systemParams == null
    }

    def "getPostById gives the exact coordinates to a signed-in reader and hides them from an anonymous one (B11)"() {
        given:
        def post = savedPost()
        post.setLocation(new org.locationtech.jts.geom.GeometryFactory(new org.locationtech.jts.geom.PrecisionModel(), 4326)
                .createPoint(new org.locationtech.jts.geom.Coordinate(106.7, 10.8)))
        post.setLocationName("Court 1")

        when:
        def signedIn = postService.getPostById(postId, userId)
        def anonymous = postService.getPostById(postId, null)

        then:
        2 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postGate.require(post, null, _, _, _, _) >> post
        _ * postLikeRepository.countByPostId(postId) >> 1L
        _ * commentRepository.countByPostIdAndIsActiveTrue(postId) >> 1L
        _ * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> true
        signedIn.latitude == 10.8d
        signedIn.longitude == 106.7d
        anonymous.latitude == null
        anonymous.longitude == null
        anonymous.locationName == "Court 1"
        anonymous.isLikedByCurrentUser == false
    }

    def "getPostById returns likeCount and commentCount from DB on cache miss"() {
        given:
        def post = savedPost()

        when:
        def result = postService.getPostById(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        // Redis cache miss → DB fallback
        1 * postLikeRepository.countByPostId(postId) >> 5L
        1 * commentRepository.countByPostIdAndIsActiveTrue(postId) >> 3L
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> true
        result.id == postId
        result.likeCount == 5L
        result.commentCount == 3L
        result.isLikedByCurrentUser == true
    }

    def "getPostById reads likeCount and commentCount from Redis on cache hit"() {
        given:
        def post = savedPost()

        when:
        def result = postService.getPostById(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        valueOps.get("post:" + postId + ":likes") >> "7"
        valueOps.get("post:" + postId + ":comments") >> "2"
        0 * postLikeRepository.countByPostId(_)
        0 * commentRepository.countByPostIdAndIsActiveTrue(_)
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> false
        result.likeCount == 7L
        result.commentCount == 2L
    }

    def "getPostById throws NotFoundException when post not found"() {
        when:
        postService.getPostById(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.empty()
        1 * postGate.require(null, userId, _, _, _, _) >> { throw new NotFoundException("Post not found") }
        thrown(NotFoundException)
    }

    def "getPostById throws ForbiddenException when caller cannot view the post"() {
        given:
        def post = savedPost()

        when:
        postService.getPostById(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> { throw new ForbiddenException("You don't have access to this post") }
        thrown(ForbiddenException)
    }

    // ── getMyPosts (B10: by id cursor) ────────────────────────────────────────

    def "getMyPosts with no cursor returns the newest page and its markers, scoped to USER_FEED"() {
        given:
        stubAnyCounts()

        when:
        def result = postService.getMyPosts(userId, null, null, 2)

        then:
        1 * postRepository.findOwnNewest(userId, [PostType.USER_FEED], PageRequest.of(0, 3)) >>
                [feedPost(30), feedPost(20), feedPost(10)]
        0 * postRepository.findOwnNewerThan(*_)
        0 * postRepository.findOwnOlderThan(*_)
        result.content*.id == [30L, 20L]
        result.hasMore
        result.topId == 30L
        result.bottomId == 20L
    }

    // GROUP_SYSTEM/SESSION_POST are internal anchors, never meant to be reachable via
    // /api/posts/** — this asserts the repository call itself is scoped to USER_FEED, so a future
    // broadening of the type list would fail this test rather than silently reintroducing the leak.
    def "getMyPosts never queries GROUP_SYSTEM or SESSION_POST types, on any of the three reads"() {
        when:
        postService.getMyPosts(userId, 100L, 80L, 2)

        then:
        1 * postRepository.findOwnNewerThan(userId, { List types ->
            !types.contains(PostType.GROUP_SYSTEM) && !types.contains(PostType.SESSION_POST)
        }, 100L, _) >> []
        1 * postRepository.findOwnOlderThan(userId, { List types ->
            !types.contains(PostType.GROUP_SYSTEM) && !types.contains(PostType.SESSION_POST)
        }, 80L, _) >> []
    }

    def "getMyPosts with 10 new posts returns them first, then fills the page with older ones"() {
        given:
        stubAnyCounts()
        def newer = (101L..110L).collect { feedPost(it) }
        def older = (79L..60L).collect { feedPost(it) }

        when:
        def result = postService.getMyPosts(userId, 100L, 80L, 20)

        then:
        1 * postRepository.findOwnNewerThan(userId, _, 100L, PageRequest.of(0, 21)) >> newer
        1 * postRepository.findOwnOlderThan(userId, _, 80L, PageRequest.of(0, 11)) >> older.take(11)
        result.content*.id == [110L, 109L, 108L, 107L, 106L, 105L, 104L, 103L, 102L, 101L,
                               79L, 78L, 77L, 76L, 75L, 74L, 73L, 72L, 71L, 70L]
        result.hasMore
        result.topId == 110L
        result.bottomId == 70L
    }

    def "getMyPosts clamps the page size to 1..50 and refuses a bad cursor"() {
        when:
        postService.getMyPosts(userId, null, null, requested)

        then:
        1 * postRepository.findOwnNewest(userId, _, PageRequest.of(0, fetched)) >> []

        where:
        requested | fetched
        0         | 2
        500       | 51
    }

    def "getMyPosts refuses a cursor with only one marker or a top below the bottom"() {
        when:
        postService.getMyPosts(userId, top, bottom, 20)

        then:
        def ex = thrown(BadRequestException)
        ex.errorCode == "POST_FEED_CURSOR_INVALID"
        0 * postRepository._

        where:
        top  | bottom
        100L | null
        null | 80L
        50L  | 80L
    }

    // ── getPersonalizedFeed (B8: by id cursor) ────────────────────────────────

    private Post feedPost(long id, UUID author = userId, PostType type = PostType.USER_FEED, Long gId = null) {
        Post.builder()
                .id(id).userId(author).groupId(gId).postType(type)
                .content("post " + id).visibility("public")
                .media([]).hashtags([]).createdAt(Instant.now()).updatedAt(Instant.now()).build()
    }

    private void stubAnyCounts() {
        postLikeRepository.countByPostId(_) >> 0L
        commentRepository.countByPostIdAndIsActiveTrue(_) >> 0L
        postLikeRepository.existsByPostIdAndUserId(_, _) >> false
    }

    private void stubFeedSources(List<UUID> friends = [], List<Long> groups = []) {
        userFriendService.getAcceptedFriendIds(userId) >> friends
        groupService.getGroupIdsBySportProfiles(userId) >> groups
        postLikeRepository.countByPostId(_) >> 0L
        commentRepository.countByPostIdAndIsActiveTrue(_) >> 0L
        postLikeRepository.existsByPostIdAndUserId(_, _) >> false
    }

    def "feed with no cursor returns the newest page and its markers"() {
        given:
        stubFeedSources()

        when:
        def result = postService.getPersonalizedFeed(userId, null, null, null, null, null, 2)

        then:
        1 * postRepository.findFeedNewest(userId, [new UUID(0, 0)], [-1L], false, 0L, false, 0L, 0L, PageRequest.of(0, 3)) >>
                [feedPost(30), feedPost(20), feedPost(10)]
        0 * postRepository.findFeedNewerThan(*_)
        0 * postRepository.findFeedOlderThan(*_)
        result.content*.id == [30L, 20L]
        result.hasMore
        result.topId == 30L
        result.bottomId == 20L
    }

    def "feed with no cursor and fewer posts than a page has no more"() {
        given:
        stubFeedSources()

        when:
        def result = postService.getPersonalizedFeed(userId, null, null, null, null, null, 20)

        then:
        1 * postRepository.findFeedNewest(*_) >> [feedPost(5)]
        !result.hasMore
        result.content*.id == [5L]
    }

    def "feed with no cursor and no posts has no markers"() {
        given:
        stubFeedSources()

        when:
        def result = postService.getPersonalizedFeed(userId, null, null, null, null, null, 20)

        then:
        1 * postRepository.findFeedNewest(*_) >> []
        result.content.isEmpty()
        !result.hasMore
        result.topId == null
        result.bottomId == null
    }

    def "feed with a cursor and no new posts continues with older ones"() {
        given:
        stubFeedSources()

        when:
        def result = postService.getPersonalizedFeed(userId, 100L, 80L, null, null, null, 2)

        then:
        1 * postRepository.findFeedNewerThan(userId, _, _, false, 0L, false, 0L, 0L, 100L, PageRequest.of(0, 3)) >> []
        1 * postRepository.findFeedOlderThan(userId, _, _, false, 0L, false, 0L, 0L, 80L, PageRequest.of(0, 3)) >>
                [feedPost(70), feedPost(60), feedPost(50)]
        result.content*.id == [70L, 60L]
        result.hasMore
        result.topId == 100L
        result.bottomId == 60L
    }

    def "feed with 10 new posts returns them first, then fills the page with older ones"() {
        given: "page size 20, the reader holds 100..80 and 10 posts (101..110) were created meanwhile"
        stubFeedSources()
        def newer = (101L..110L).collect { feedPost(it) }          // oldest first, as the query returns them
        def older = (79L..60L).collect { feedPost(it) }            // newest first; 20 rows = remaining(10) + 10 extra

        when:
        def result = postService.getPersonalizedFeed(userId, 100L, 80L, null, null, null, 20)

        then:
        1 * postRepository.findFeedNewerThan(userId, _, _, false, 0L, false, 0L, 0L, 100L, PageRequest.of(0, 21)) >> newer
        1 * postRepository.findFeedOlderThan(userId, _, _, false, 0L, false, 0L, 0L, 80L, PageRequest.of(0, 11)) >> older.take(11)
        result.content*.id == [110L, 109L, 108L, 107L, 106L, 105L, 104L, 103L, 102L, 101L,
                               79L, 78L, 77L, 76L, 75L, 74L, 73L, 72L, 71L, 70L]
        result.hasMore
        result.topId == 110L
        result.bottomId == 70L
    }

    def "feed with 30 new posts returns the 20 closest to the top and leaves the rest for the next call"() {
        given:
        stubFeedSources()
        def newer = (101L..121L).collect { feedPost(it) }          // 21 rows: size + 1, oldest first

        when:
        def result = postService.getPersonalizedFeed(userId, 100L, 80L, null, null, null, 20)

        then:
        1 * postRepository.findFeedNewerThan(userId, _, _, false, 0L, false, 0L, 0L, 100L, PageRequest.of(0, 21)) >> newer
        0 * postRepository.findFeedOlderThan(*_)
        result.content*.id == (120L..101L).toList()
        result.hasMore
        result.topId == 120L
        result.bottomId == 80L
    }

    def "feed whose page is exactly full of new posts checks whether older ones remain"() {
        given:
        stubFeedSources()

        when:
        def none = postService.getPersonalizedFeed(userId, 100L, 80L, null, null, null, 2)

        then:
        1 * postRepository.findFeedNewerThan(*_) >> [feedPost(101), feedPost(102)]
        1 * postRepository.findFeedOlderThan(userId, _, _, false, 0L, false, 0L, 0L, 80L, PageRequest.of(0, 1)) >> []
        none.content*.id == [102L, 101L]
        !none.hasMore
    }

    def "feed with a cursor and nothing older or newer has no more"() {
        given:
        stubFeedSources()

        when:
        def result = postService.getPersonalizedFeed(userId, 100L, 80L, null, null, null, 20)

        then:
        1 * postRepository.findFeedNewerThan(*_) >> [feedPost(101)]
        1 * postRepository.findFeedOlderThan(userId, _, _, false, 0L, false, 0L, 0L, 80L, PageRequest.of(0, 20)) >> [feedPost(70)]
        result.content*.id == [101L, 70L]
        !result.hasMore
        result.topId == 101L
        result.bottomId == 70L
    }

    def "feed passes the sport filter to the query"() {
        given:
        stubFeedSources()

        when:
        postService.getPersonalizedFeed(userId, null, null, 5L, null, null, 20)

        then:
        1 * postRepository.findFeedNewest(userId, _, _, true, 5L, false, 0L, 0L, _) >> []
    }

    def "feed passes friends and sport-matched groups to the query"() {
        given:
        def friendId = UUID.randomUUID()
        stubFeedSources([friendId], [groupId])

        when:
        postService.getPersonalizedFeed(userId, null, null, null, null, null, 20)

        then:
        1 * postRepository.findFeedNewest(userId, [friendId], [groupId], false, 0L, false, 0L, 0L, _) >> []
    }

    def "feed clamps the page size to 1..50"() {
        given:
        stubFeedSources()

        when:
        postService.getPersonalizedFeed(userId, null, null, null, null, null, requested)

        then:
        1 * postRepository.findFeedNewest(_, _, _, _, _, _, _, _, PageRequest.of(0, fetched)) >> []

        where:
        requested | fetched
        0         | 2
        -5        | 2
        20        | 21
        500       | 51
    }

    def "B9 feed with a country or a region turns the community source on; neither means none"() {
        given:
        stubFeedSources()

        when:
        postService.getPersonalizedFeed(userId, null, null, null, country, region, 20)

        then:
        1 * postRepository.findFeedNewest(userId, _, _, false, 0L, communityOn, countryArg, regionArg, PageRequest.of(0, 21)) >> []

        where:
        country | region | communityOn | countryArg | regionArg
        null    | null   | false       | 0L         | 0L
        null    | 3L     | true        | 0L         | 3L
        10L     | null   | true        | 10L        | 0L
        10L     | 3L     | true        | 10L        | 3L
    }

    def "feed refuses a cursor with only one marker or a top below the bottom"() {
        when:
        postService.getPersonalizedFeed(userId, top, bottom, null, null, null, 20)

        then:
        def ex = thrown(BadRequestException)
        ex.errorCode == "POST_FEED_CURSOR_INVALID"
        0 * postRepository._

        where:
        top  | bottom
        100L | null
        null | 80L
        50L  | 80L
    }

    // ── getGroupPosts (B10: by id cursor) ─────────────────────────────────────

    def "getGroupPosts with no cursor returns a member the newest page and its markers"() {
        given:
        stubAnyCounts()

        when:
        def result = postService.getGroupPosts(groupId, userId, null, null, 2)

        then:
        1 * groupService.isGroupMember(groupId, userId) >> true
        1 * postRepository.findGroupNewest(groupId, PageRequest.of(0, 3)) >>
                [feedPost(30, userId, PostType.GROUP_POST, groupId), feedPost(20, userId, PostType.GROUP_POST, groupId), feedPost(10, userId, PostType.GROUP_POST, groupId)]
        result.content*.id == [30L, 20L]
        result.content[0].groupId == groupId
        result.hasMore
        result.topId == 30L
        result.bottomId == 20L
    }

    def "getGroupPosts with a cursor returns the newer posts first, then older ones"() {
        given:
        stubAnyCounts()

        when:
        def result = postService.getGroupPosts(groupId, userId, 100L, 80L, 3)

        then:
        1 * groupService.isGroupMember(groupId, userId) >> true
        1 * postRepository.findGroupNewerThan(groupId, 100L, PageRequest.of(0, 4)) >> [feedPost(101)]
        1 * postRepository.findGroupOlderThan(groupId, 80L, PageRequest.of(0, 3)) >> [feedPost(70), feedPost(60)]
        result.content*.id == [101L, 70L, 60L]
        !result.hasMore
        result.topId == 101L
        result.bottomId == 60L
    }

    def "getGroupPosts throws ForbiddenException for non-member"() {
        given:
        def nonMember = UUID.randomUUID()

        when:
        postService.getGroupPosts(groupId, nonMember, null, null, 20)

        then:
        1 * groupService.isGroupMember(groupId, nonMember) >> false
        0 * postRepository._
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_GROUP_MEMBER_REQUIRED'
    }

    def "getGroupPosts throws ForbiddenException for unauthenticated caller"() {
        when:
        postService.getGroupPosts(groupId, null, null, null, 20)

        then:
        0 * groupService.isGroupMember(_, _)
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_GROUP_MEMBER_REQUIRED'
    }

    def "getGroupPosts refuses a bad cursor from a member"() {
        when:
        postService.getGroupPosts(groupId, userId, 50L, 80L, 20)

        then:
        1 * groupService.isGroupMember(groupId, userId) >> true
        0 * postRepository._
        def ex = thrown(BadRequestException)
        ex.errorCode == "POST_FEED_CURSOR_INVALID"
    }

    // ── updatePost ────────────────────────────────────────────────────────────

    def "updatePost succeeds when user is owner"() {
        given:
        def post = savedPost()
        def request = CreatePostRequest.builder()
                .content("Updated")
                .build()

        when:
        def result = postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        1 * postRepository.save(_ as Post) >> post
        stubCounts()
        result != null
    }

    def "updatePost throws BadRequestException when user is not owner"() {
        given:
        def post = Post.builder().id(postId).userId(UUID.randomUUID()).content("X").build()
        def request = CreatePostRequest.builder().content("Updated").build()

        when:
        postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_EDIT_FORBIDDEN'
    }

    def "updatePost allows group owner to edit GROUP_BROADCAST content as non-creator"() {
        given:
        def creatorId = UUID.randomUUID()
        def post = Post.builder()
                .id(postId).userId(creatorId).groupId(groupId).postType(PostType.GROUP_BROADCAST)
                .content("old").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def request = CreatePostRequest.builder().content("Updated broadcast").build()

        when:
        def result = postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.save(_ as Post) >> post
        stubCounts()
        result != null
    }

    def "updatePost allows group admin to edit GROUP_BROADCAST content as non-creator"() {
        given:
        def creatorId = UUID.randomUUID()
        def post = Post.builder()
                .id(postId).userId(creatorId).groupId(groupId).postType(PostType.GROUP_BROADCAST)
                .content("old").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def request = CreatePostRequest.builder().content("Updated broadcast").build()

        when:
        def result = postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.save(_ as Post) >> post
        stubCounts()
        result != null
    }

    def "updatePost throws BadRequestException when caller is neither creator nor group owner/admin for GROUP_BROADCAST"() {
        given:
        def creatorId = UUID.randomUUID()
        def post = Post.builder()
                .id(postId).userId(creatorId).groupId(groupId).postType(PostType.GROUP_BROADCAST)
                .content("old").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def request = CreatePostRequest.builder().content("Updated broadcast").build()

        when:
        postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, userId) >> false
        0 * postRepository.save(_)
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_EDIT_FORBIDDEN'
    }

    def "updatePost still restricts GROUP_POST edits to the creator"() {
        given:
        def creatorId = UUID.randomUUID()
        def post = Post.builder()
                .id(postId).userId(creatorId).groupId(groupId).postType(PostType.GROUP_POST)
                .content("old").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def request = CreatePostRequest.builder().content("Updated").build()

        when:
        postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        0 * groupService._
        0 * postRepository.save(_)
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_EDIT_FORBIDDEN'
    }

    def "updatePost rejects GROUP_SYSTEM posts even for the nominal author"() {
        given: "the post is authored (per B9) by the current owner, who tries to edit it"
        def post = savedPost(PostType.GROUP_SYSTEM, groupId)
        def request = CreatePostRequest.builder().content("rewritten").build()

        when:
        postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        0 * groupService._
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_TYPE_NOT_EDITABLE'
    }

    def "updatePost rejects SESSION_POST posts even for the nominal author"() {
        given:
        def post = savedPost(PostType.SESSION_POST)
        def request = CreatePostRequest.builder().content("rewritten").build()

        when:
        postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        0 * groupService._
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_TYPE_NOT_EDITABLE'
    }

    // ── deletePost ────────────────────────────────────────────────────────────

    def "deletePost soft deletes post when user is owner"() {
        given:
        def post = savedPost()

        when:
        postService.deletePost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.save({ Post p -> !p.isActive }) >> post
    }

    def "deletePost throws BadRequestException when user is not owner"() {
        given:
        def post = Post.builder().id(postId).userId(UUID.randomUUID()).content("X").build()

        when:
        postService.deletePost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * groupService._
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_DELETE_FORBIDDEN'
    }

    def "deletePost allows group owner to delete GROUP_POST"() {
        given:
        def callerId = UUID.randomUUID()
        def post = savedPost(PostType.GROUP_POST, groupId)

        when:
        postService.deletePost(postId, callerId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, callerId) >> true
        1 * postRepository.save({ Post p -> !p.isActive }) >> post
    }

    def "deletePost allows group admin to delete GROUP_BROADCAST"() {
        given:
        def callerId = UUID.randomUUID()
        def post = savedPost(PostType.GROUP_BROADCAST, groupId)

        when:
        postService.deletePost(postId, callerId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, callerId) >> true
        1 * postRepository.save({ Post p -> !p.isActive }) >> post
    }

    def "deletePost throws BadRequestException when non-member tries to delete GROUP_POST"() {
        given:
        def callerId = UUID.randomUUID()
        def post = savedPost(PostType.GROUP_POST, groupId)

        when:
        postService.deletePost(postId, callerId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, callerId) >> false
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_DELETE_FORBIDDEN'
    }

    def "deletePost rejects GROUP_SYSTEM posts even for the group owner"() {
        given: "the post is authored (per B9) by the current owner, who tries to delete it"
        def post = savedPost(PostType.GROUP_SYSTEM, groupId)

        when:
        postService.deletePost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * groupService._
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_TYPE_NOT_DELETABLE'
    }

    def "deletePost rejects SESSION_POST posts even for the nominal author"() {
        given:
        def post = savedPost(PostType.SESSION_POST)

        when:
        postService.deletePost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * groupService._
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_TYPE_NOT_DELETABLE'
    }

    // ── getActiveBroadcasts ───────────────────────────────────────────────────

    def "getActiveBroadcasts returns broadcasts scoped to caller's sport-matched groups"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def page = new PageImpl<>([savedPost(PostType.GROUP_BROADCAST, groupId)])

        when:
        def result = postService.getActiveBroadcasts(userId, pageable)

        then:
        1 * groupService.getGroupIdsBySportProfiles(userId) >> [groupId]
        1 * postRepository.findActiveBroadcasts([groupId], pageable) >> page
        stubCounts()
        result.content.size() == 1
        result.content[0].postType == PostType.GROUP_BROADCAST
    }

    def "getActiveBroadcasts uses sentinel group id when caller has no sport-matched groups"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def page = new PageImpl<>([])

        when:
        def result = postService.getActiveBroadcasts(userId, pageable)

        then:
        1 * groupService.getGroupIdsBySportProfiles(userId) >> []
        1 * postRepository.findActiveBroadcasts([-1L], pageable) >> page
        result.content.isEmpty()
    }

    // ── updateBroadcastEndTime ────────────────────────────────────────────────

    def "updateBroadcastEndTime succeeds when caller is group owner"() {
        given:
        def post = savedPost(PostType.GROUP_BROADCAST, groupId)
        def newEndTime = Instant.now().plus(6, ChronoUnit.HOURS)

        when:
        def result = postService.updateBroadcastEndTime(postId, userId, newEndTime)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.save({ Post p -> p.broadcastEndTime == newEndTime }) >> post
        stubCounts()
        result != null
    }

    def "updateBroadcastEndTime succeeds when caller is group admin"() {
        given:
        def post = savedPost(PostType.GROUP_BROADCAST, groupId)
        def newEndTime = Instant.now().plus(6, ChronoUnit.HOURS)

        when:
        def result = postService.updateBroadcastEndTime(postId, userId, newEndTime)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, userId) >> true
        1 * postRepository.save(_ as Post) >> post
        stubCounts()
        result != null
    }

    def "updateBroadcastEndTime throws BadRequestException when caller is neither owner nor admin"() {
        given:
        def post = savedPost(PostType.GROUP_BROADCAST, groupId)
        def newEndTime = Instant.now().plus(6, ChronoUnit.HOURS)

        when:
        postService.updateBroadcastEndTime(postId, userId, newEndTime)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, userId) >> false
        0 * postRepository.save(_)
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_BROADCAST_ADMIN_REQUIRED'
    }

    def "updateBroadcastEndTime throws BadRequestException when newEndTime is not strictly future"() {
        given:
        def post = savedPost(PostType.GROUP_BROADCAST, groupId)

        when:
        postService.updateBroadcastEndTime(postId, userId, Instant.now().minus(1, ChronoUnit.MINUTES))

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * groupService.canManagePosts(groupId, userId) >> true
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_BROADCAST_END_TIME_PAST'
    }

    def "updateBroadcastEndTime throws BadRequestException when target post is not GROUP_BROADCAST"() {
        given:
        def post = savedPost(PostType.USER_FEED)

        when:
        postService.updateBroadcastEndTime(postId, userId, Instant.now().plus(1, ChronoUnit.HOURS))

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * groupService._
        0 * postRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_NOT_BROADCAST'
    }

    def "updateBroadcastEndTime throws NotFoundException when post does not exist"() {
        when:
        postService.updateBroadcastEndTime(postId, userId, Instant.now().plus(1, ChronoUnit.HOURS))

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.empty()
        def e = thrown(NotFoundException)
        e.errorCode == 'POST_NOT_FOUND'
    }

    // ── likePost / unlikePost ─────────────────────────────────────────────────

    def "likePost creates like when not already liked"() {
        given:
        def post = savedPost()

        when:
        postService.likePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> false
        1 * postLikeRepository.save(_ as PostLike) >> new PostLike()
        1 * stringRedisTemplate.execute(_ as RedisScript, ["post:" + postId + ":likes"])
    }

    def "likePost writes post.like.created for the post owner when someone else likes it (B7)"() {
        given:
        def ownerId = UUID.randomUUID()
        def post = savedPost().tap { it.userId = ownerId }

        when:
        postService.likePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> false
        1 * postLikeRepository.save(_ as PostLike) >> new PostLike()
        1 * postOutboxWriter.record("post.like.created", { it.postId == postId && it.actorId == userId && it.recipientUserId == ownerId })
    }

    def "likePost writes no event for a like of one's own post (B7)"() {
        given:
        def post = savedPost()

        when:
        postService.likePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> false
        1 * postLikeRepository.save(_ as PostLike) >> new PostLike()
        0 * postOutboxWriter.record(*_)
    }

    def "likePost writes no event for a GROUP_SYSTEM post, nobody wrote it (B7)"() {
        given:
        def post = savedPost(PostType.GROUP_SYSTEM, 9L).tap { it.userId = UUID.randomUUID() }

        when:
        postService.likePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> false
        1 * postLikeRepository.save(_ as PostLike) >> new PostLike()
        0 * postOutboxWriter.record(*_)
    }

    def "likePost writes no event when the like is refused as already liked (B7)"() {
        given:
        def post = savedPost().tap { it.userId = UUID.randomUUID() }

        when:
        postService.likePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> true
        0 * postOutboxWriter.record(*_)
        thrown(ConflictException)
    }

    def "unlikePost writes post.like.removed for the post owner (B7)"() {
        given:
        def ownerId = UUID.randomUUID()
        def post = savedPost().tap { it.userId = ownerId }

        when:
        postService.unlikePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> true
        1 * postLikeRepository.deleteByPostIdAndUserId(postId, userId)
        1 * postOutboxWriter.record("post.like.removed", { it.postId == postId && it.actorId == userId && it.recipientUserId == ownerId })
    }

    def "getDistinctCommenterIds returns the distinct active user commenters from one query (B7)"() {
        given:
        def a = UUID.randomUUID()
        def b = UUID.randomUUID()

        when:
        def result = postService.getDistinctCommenterIds(postId)

        then:
        1 * commentRepository.findDistinctActiveUserCommentAuthors(postId) >> [a, b]
        result == [a, b]
    }

    def "likePost throws BadRequestException when already liked"() {
        given:
        def post = savedPost()

        when:
        postService.likePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> true
        def e = thrown(ConflictException)
        e.errorCode == 'POST_ALREADY_LIKED'
    }

    def "likePost throws NotFoundException when post does not exist"() {
        when:
        postService.likePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.empty()
        1 * postGate.require(null, userId, _, _, _, _) >> { throw new NotFoundException("Post not found") }
        thrown(NotFoundException)
    }

    def "likePost throws ForbiddenException when caller cannot view the post"() {
        given:
        def post = savedPost()

        when:
        postService.likePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> { throw new ForbiddenException("You don't have access to this post") }
        thrown(ForbiddenException)
    }

    def "unlikePost removes like when liked"() {
        given:
        def post = savedPost()

        when:
        postService.unlikePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> true
        1 * postLikeRepository.deleteByPostIdAndUserId(postId, userId)
        1 * stringRedisTemplate.execute(_ as RedisScript, ["post:" + postId + ":likes"])
    }

    def "unlikePost throws BadRequestException when not liked"() {
        given:
        def post = savedPost()

        when:
        postService.unlikePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> post
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> false
        def e = thrown(ConflictException)
        e.errorCode == 'POST_NOT_LIKED'
    }

    def "unlikePost throws NotFoundException when post does not exist"() {
        when:
        postService.unlikePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.empty()
        1 * postGate.require(null, userId, _, _, _, _) >> { throw new NotFoundException("Post not found") }
        thrown(NotFoundException)
    }

    def "unlikePost throws ForbiddenException when caller cannot view the post"() {
        given:
        def post = savedPost()

        when:
        postService.unlikePost(postId, userId)

        then:
        1 * postRepository.findById(postId) >> Optional.of(post)
        1 * postGate.require(post, userId, _, _, _, _) >> { throw new ForbiddenException("You don't have access to this post") }
        thrown(ForbiddenException)
    }

    // ── likeSessionPost / unlikeSessionPost (SESSION-10/A17) — bypass PostGate ─

    def "likeSessionPost bypasses PostGate, only checks the post is an active SESSION_POST"() {
        given:
        def post = savedPost(PostType.SESSION_POST).tap { it.userId = UUID.randomUUID() }

        when:
        postService.likeSessionPost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> false
        1 * postLikeRepository.save(_ as PostLike) >> new PostLike()
        1 * stringRedisTemplate.execute(_ as RedisScript, ["post:" + postId + ":likes"])
        0 * postOutboxWriter.record(*_)
    }

    def "likeSessionPost throws BadRequestException when already liked"() {
        given:
        def post = savedPost(PostType.SESSION_POST)

        when:
        postService.likeSessionPost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> true
        def e = thrown(ConflictException)
        e.errorCode == 'POST_ALREADY_LIKED'
    }

    def "likeSessionPost throws NotFoundException when the post doesn't exist"() {
        when:
        postService.likeSessionPost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.empty()
        0 * postGate._
        def e = thrown(NotFoundException)
        e.errorCode == 'POST_NOT_FOUND'
    }

    def "likeSessionPost throws NotFoundException when the post exists but isn't a SESSION_POST"() {
        given:
        def post = savedPost(PostType.USER_FEED)

        when:
        postService.likeSessionPost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        0 * postLikeRepository._
        def e = thrown(NotFoundException)
        e.errorCode == 'POST_NOT_FOUND'
    }

    def "unlikeSessionPost bypasses PostGate, only checks the post is an active SESSION_POST"() {
        given:
        def post = savedPost(PostType.SESSION_POST).tap { it.userId = UUID.randomUUID() }

        when:
        postService.unlikeSessionPost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        1 * postLikeRepository.existsByPostIdAndUserId(postId, userId) >> true
        1 * postLikeRepository.deleteByPostIdAndUserId(postId, userId)
        1 * stringRedisTemplate.execute(_ as RedisScript, ["post:" + postId + ":likes"])
        0 * postOutboxWriter.record(*_)
    }

    def "unlikeSessionPost throws NotFoundException when the post exists but isn't a SESSION_POST"() {
        given:
        def post = savedPost(PostType.GROUP_POST, groupId)

        when:
        postService.unlikeSessionPost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        0 * postGate._
        0 * postLikeRepository._
        def e = thrown(NotFoundException)
        e.errorCode == 'POST_NOT_FOUND'
    }

    // ── getSessionPostLikeInfo (batch, no-N+1 for SessionServiceImpl.mapToResponses) ─

    def "getSessionPostLikeInfo returns like count + isLikedByCurrentUser per postId in one batch"() {
        given:
        def post1 = Post.builder().id(1L).userId(userId).postType(PostType.SESSION_POST)
                .content("c").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def post2 = Post.builder().id(2L).userId(userId).postType(PostType.SESSION_POST)
                .content("c").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        def result = postService.getSessionPostLikeInfo([1L, 2L], userId)

        then:
        1 * postRepository.findByIdInAndIsActiveTrue([1L, 2L]) >> [post1, post2]
        1 * postLikeRepository.countAndCallerLikedGroupedByPostIdIn([1L, 2L], userId) >>
                [[1L, 3L, 0L] as Object[], [2L, 1L, 1L] as Object[]]
        result.size() == 2
        result[1L].likeCount == 3L
        result[1L].isLikedByCurrentUser == false
        result[2L].likeCount == 1L
        result[2L].isLikedByCurrentUser == true
    }

    def "getSessionPostLikeInfo defaults to zero/false for a valid postId with no like rows at all"() {
        given:
        def post = Post.builder().id(1L).userId(userId).postType(PostType.SESSION_POST)
                .content("c").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        def result = postService.getSessionPostLikeInfo([1L], userId)

        then:
        1 * postRepository.findByIdInAndIsActiveTrue([1L]) >> [post]
        // GROUP BY produces no row at all for a postId with zero PostLike rows.
        1 * postLikeRepository.countAndCallerLikedGroupedByPostIdIn([1L], userId) >> []
        result[1L].likeCount == 0L
        result[1L].isLikedByCurrentUser == false
    }

    def "getSessionPostLikeInfo silently drops a postId that isn't an active SESSION_POST"() {
        given:
        def sessionPost = Post.builder().id(1L).userId(userId).postType(PostType.SESSION_POST)
                .content("c").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def feedPost = Post.builder().id(2L).userId(userId).postType(PostType.USER_FEED)
                .content("c").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        def result = postService.getSessionPostLikeInfo([1L, 2L, 99L], userId)

        then:
        1 * postRepository.findByIdInAndIsActiveTrue([1L, 2L, 99L]) >> [sessionPost, feedPost]
        1 * postLikeRepository.countAndCallerLikedGroupedByPostIdIn([1L], userId) >> []
        result.keySet() == [1L] as Set
    }

    def "getSessionPostLikeInfo returns empty map for an empty postIds list, no repository calls"() {
        when:
        def result = postService.getSessionPostLikeInfo([], userId)

        then:
        0 * postRepository._
        0 * postLikeRepository._
        result.isEmpty()
    }

    def "getSessionPostLikeInfo treats a null currentUserId as nobody having liked anything"() {
        given:
        def post = Post.builder().id(1L).userId(userId).postType(PostType.SESSION_POST)
                .content("c").visibility("public").media([]).hashtags([])
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        def result = postService.getSessionPostLikeInfo([1L], null)

        then:
        1 * postRepository.findByIdInAndIsActiveTrue([1L]) >> [post]
        // A null userId still reaches the merged query — SQL's `pl.userId = NULL` never matches,
        // so callerLikedSum degrades to 0/null for every row without a separate code path.
        1 * postLikeRepository.countAndCallerLikedGroupedByPostIdIn([1L], null) >> [[1L, 2L, 0L] as Object[]]
        result[1L].likeCount == 2L
        result[1L].isLikedByCurrentUser == false
    }

    // ── B26: getActiveBroadcastContents ─────────────────────────────────────────

    def "getActiveBroadcastContents: a null or empty list is an empty map and asks nobody"() {
        when:
        def fromNull = postService.getActiveBroadcastContents(null)
        def fromEmpty = postService.getActiveBroadcastContents([])

        then:
        fromNull == [:]
        fromEmpty == [:]
        0 * groupService.getPublicActiveGroupIds(_)
        0 * postRepository.findActiveBroadcastContentsByGroupIds(_)
    }

    def "getActiveBroadcastContents: only public active groups are looked up; if none is, the post table is not read"() {
        when:
        def result = postService.getActiveBroadcastContents([1L, 2L])

        then: "the group domain keeps no id (every group is private or inactive)"
        1 * groupService.getPublicActiveGroupIds([1L, 2L]) >> []
        0 * postRepository.findActiveBroadcastContentsByGroupIds(_)
        result == [:]
    }

    def "getActiveBroadcastContents: only the ids the group domain confirmed reach the query, the newest broadcast of a group wins, and no user is read"() {
        when:
        def result = postService.getActiveBroadcastContents([1L, 2L, 3L])

        then: "group 1 has two active rows (the newer first, as the query orders them), group 3 has one; group 2 was dropped by the guard"
        1 * groupService.getPublicActiveGroupIds([1L, 2L, 3L]) >> [1L, 3L]
        1 * postRepository.findActiveBroadcastContentsByGroupIds([1L, 3L]) >> [
                new ActiveBroadcastContent(1L, "newest of group 1"), new ActiveBroadcastContent(3L, "group 3"),
                new ActiveBroadcastContent(1L, "older of group 1")]
        0 * userService.getUserSummariesByIds(_)

        and: "one text per group, the newest row"
        result == [(1L): "newest of group 1", (3L): "group 3"]
    }

    // ── B26: getActiveBroadcastCreatedAt (the light step) ─────────────────────────────────

    def "getActiveBroadcastCreatedAt: a null or empty list is an empty map and asks nobody"() {
        when:
        def fromNull = postService.getActiveBroadcastCreatedAt(null)
        def fromEmpty = postService.getActiveBroadcastCreatedAt([])

        then:
        fromNull == [:]
        fromEmpty == [:]
        0 * groupService.getPublicActiveGroupIds(_)
        0 * postRepository.findActiveBroadcastTimesByGroupIds(_)
    }

    def "getActiveBroadcastCreatedAt: only public active groups are looked up, the newest broadcast of a group wins, and no author is read"() {
        given:
        def now = Instant.parse("2026-12-04T10:00:00Z")

        when:
        def result = postService.getActiveBroadcastCreatedAt([1L, 2L, 3L])

        then: "group 2 is dropped by the guard"
        1 * groupService.getPublicActiveGroupIds([1L, 2L, 3L]) >> [1L, 3L]
        1 * postRepository.findActiveBroadcastTimesByGroupIds([1L, 3L]) >> [
                new ActiveBroadcastTime(1L, now.plusSeconds(60)), new ActiveBroadcastTime(3L, now.plusSeconds(30)), new ActiveBroadcastTime(1L, now)]
        0 * userService.getUserSummariesByIds(_)

        and: "one time per group, the newest row"
        result == [(1L): now.plusSeconds(60), (3L): now.plusSeconds(30)]
    }

    def "getActiveBroadcastCreatedAt: a long list goes in chunks of 1,000, one guard call and one query per chunk, never one per group"() {
        given: "2,500 groups"
        def ids = (1L..2500L).toList()
        def now = Instant.parse("2026-12-04T10:00:00Z")

        when:
        def result = postService.getActiveBroadcastCreatedAt(ids)

        then: "three chunks: 1,000, 1,000 and 500"
        1 * groupService.getPublicActiveGroupIds({ it.size() == 1000 && it.first() == 1L }) >> { args -> args[0] }
        1 * groupService.getPublicActiveGroupIds({ it.size() == 1000 && it.first() == 1001L }) >> { args -> args[0] }
        1 * groupService.getPublicActiveGroupIds({ it.size() == 500 && it.first() == 2001L }) >> { args -> args[0] }
        3 * postRepository.findActiveBroadcastTimesByGroupIds(_) >> { args -> [new ActiveBroadcastTime(args[0].first(), now)] }
        result.keySet() == [1L, 1001L, 2001L] as Set
    }

    def "getActiveBroadcastCreatedAt: a chunk the guard empties does not read the post table"() {
        when:
        def result = postService.getActiveBroadcastCreatedAt([1L, 2L])

        then:
        1 * groupService.getPublicActiveGroupIds([1L, 2L]) >> []
        0 * postRepository.findActiveBroadcastTimesByGroupIds(_)
        result == [:]
    }

    // ── B13: pictures on posts ───────────────────────────────────────────────

    private static CreatePostRequest withPictures(List<UUID> mediaIds, Long sportId = null, PostType type = PostType.USER_FEED, Long groupId = null) {
        CreatePostRequest.builder().content("with pictures").postType(type).visibility("public").sportId(sportId).groupId(groupId)
                .mediaIds(mediaIds).build()
    }

    def "B13 createPost moves the pictures to the bucket the sport says BEFORE the transaction, then claims them inside it"() {
        given:
        def ids = [UUID.randomUUID(), UUID.randomUUID()]
        def request = withPictures(ids, sport)
        userSportProfileService.hasActiveProfileForActiveSport(*_) >> true
        pictures.validate(PostType.USER_FEED, request) >> ids

        when:
        postService.createPost(userId, request)

        then:
        1 * pictures.alignBuckets(userId, ids, isPublic)

        then:
        1 * txManager.getTransaction(_)

        then:
        1 * pictures.replace(_ as Post, userId, ids)

        then:
        1 * postRepository.save(_ as Post) >> savedPost()

        where:
        sport | isPublic
        3L    | true
        null  | false
    }

    def "B13 a group post's pictures always go to the private bucket, whatever sport the request carries"() {
        given:
        def ids = [UUID.randomUUID()]
        def request = withPictures(ids, 9L, PostType.GROUP_POST, groupId)
        pictures.validate(PostType.GROUP_POST, request) >> ids
        groupService.isGroupMember(groupId, userId) >> true
        groupService.getGroupSportId(groupId) >> 2L

        when:
        postService.createPost(userId, request)

        then:
        1 * pictures.alignBuckets(userId, ids, false)
        1 * postRepository.save(_ as Post) >> savedPost(PostType.GROUP_POST, groupId)
    }

    def "B13 a post with no pictures touches the media module not at all"() {
        given:
        def request = withPictures(null)
        pictures.validate(*_) >> null

        when:
        postService.createPost(userId, request)

        then:
        0 * pictures.alignBuckets(*_)
        0 * pictures.replace(*_)
        1 * postRepository.save(_ as Post) >> savedPost()
    }

    def "B13 a move that fails stops createPost before any transaction opens or any row is written"() {
        given:
        def ids = [UUID.randomUUID()]
        def request = withPictures(ids, 3L)
        pictures.validate(*_) >> ids
        pictures.alignBuckets(*_) >> { throw new IllegalStateException("store down") }

        when:
        postService.createPost(userId, request)

        then:
        thrown(IllegalStateException)
        0 * txManager.getTransaction(_)
        0 * postRepository.save(_)
    }

    def "B13 a picture that cannot be claimed fails the whole create: nothing is saved"() {
        given:
        def ids = [UUID.randomUUID()]
        def request = withPictures(ids, 3L)
        userSportProfileService.hasActiveProfileForActiveSport(*_) >> true
        pictures.validate(*_) >> ids
        pictures.replace(*_) >> { throw new ConflictException('MEDIA_ALREADY_USED', 'used', null) }

        when:
        postService.createPost(userId, request)

        then:
        thrown(ConflictException)
        0 * postRepository.save(_)
    }

    private Post postWithPictures(Long sportId, List<UUID> mediaIds) {
        def post = savedPost()
        post.sportId = sportId
        post.media = mediaIds.collect { PostMedia.builder().mediaId(it).mediaType('image').build() }
        post
    }

    def "B13 an edit with a new picture list moves them first, locks the post, then replaces them"() {
        given:
        def current = [UUID.randomUUID()]
        def wanted = [current[0], UUID.randomUUID()]
        def post = postWithPictures(3L, current)
        def request = CreatePostRequest.builder().content("edited").sportId(3L).mediaIds(wanted).build()
        pictures.validate(PostType.USER_FEED, request) >> wanted
        userSportProfileService.hasActiveProfileForActiveSport(*_) >> true

        when:
        postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)

        then:
        1 * pictures.alignBuckets(userId, wanted, true)

        then:
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)

        then:
        1 * pictures.replace(post, userId, wanted)
        1 * postRepository.save(post) >> post
    }

    def "B13 a sport change that flips the audience moves the post's pictures even when the request carries no picture list"() {
        given:
        def current = [UUID.randomUUID(), UUID.randomUUID()]
        def post = postWithPictures(3L, current)
        def request = CreatePostRequest.builder().content("edited").sportId(null).build()
        pictures.validate(*_) >> null

        when:
        postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * pictures.alignBuckets(userId, current, false)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        0 * pictures.replace(*_)
        1 * postRepository.save(_ as Post) >> post
    }

    def "B13 an edit that changes neither the pictures nor the audience moves nothing"() {
        given:
        def post = postWithPictures(3L, [UUID.randomUUID()])
        def request = CreatePostRequest.builder().content("edited").sportId(3L).build()
        pictures.validate(*_) >> null

        when:
        postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        0 * pictures.alignBuckets(*_)
        0 * pictures.replace(*_)
        1 * postRepository.save(_ as Post) >> post
    }

    def "B13 an empty list removes every picture without moving anything"() {
        given:
        def post = postWithPictures(3L, [UUID.randomUUID()])
        def request = CreatePostRequest.builder().content("edited").sportId(3L).mediaIds([]).build()
        pictures.validate(*_) >> []

        when:
        postService.updatePost(postId, userId, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        0 * pictures.alignBuckets(*_)
        1 * pictures.replace(post, userId, [])
        1 * postRepository.save(_ as Post) >> post
    }

    def "B13 a post changed by another edit since it was read is refused 409, and the pictures are put back where the saved post wants them"() {
        given:
        def current = [UUID.randomUUID()]
        def readPost = postWithPictures(3L, current)
        def lockedPost = postWithPictures(7L, current)   // someone changed the sport meanwhile
        def request = CreatePostRequest.builder().content("edited").sportId(null).build()
        pictures.validate(*_) >> null

        when:
        postService.updatePost(postId, userId, request)

        then:
        2 * postRepository.findByIdAndIsActiveTrue(postId) >>> [Optional.of(readPost), Optional.of(lockedPost)]
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(lockedPost)
        1 * pictures.alignBuckets(userId, current, false)   // the move for this edit
        1 * pictures.alignBuckets(userId, current, true)    // put back for the post as saved (a sport 7 post is public)
        0 * postRepository.save(_)
        def e = thrown(ConflictException)
        e.errorCode == 'POST_CHANGED_RETRY'
    }

    def "B13 a failed re-alignment never hides the original error"() {
        given:
        def current = [UUID.randomUUID()]
        def readPost = postWithPictures(3L, current)
        def lockedPost = postWithPictures(7L, current)
        def request = CreatePostRequest.builder().content("edited").sportId(null).build()
        pictures.validate(*_) >> null
        postRepository.findByIdAndIsActiveTrue(postId) >>> [Optional.of(readPost), Optional.of(lockedPost)]
        postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(lockedPost)
        pictures.alignBuckets(userId, current, true) >> { throw new IllegalStateException("store down") }

        when:
        postService.updatePost(postId, userId, request)

        then:
        def e = thrown(ConflictException)
        e.errorCode == 'POST_CHANGED_RETRY'
    }

    def "B13 someone who is not the author moves nothing: the edit is refused as it always was"() {
        given:
        def other = UUID.randomUUID()
        def post = postWithPictures(3L, [UUID.randomUUID()])
        def request = CreatePostRequest.builder().content("edited").sportId(null).build()
        pictures.validate(*_) >> null

        when:
        postService.updatePost(postId, other, request)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * postRepository.findByIdAndIsActiveTrueForUpdate(postId) >> Optional.of(post)
        0 * pictures.alignBuckets(*_)
        def e = thrown(ForbiddenException)
        e.errorCode == 'POST_EDIT_FORBIDDEN'
    }

    def "B13 deleting a post lets go of its pictures"() {
        given:
        def post = savedPost()

        when:
        postService.deletePost(postId, userId)

        then:
        1 * postRepository.findByIdAndIsActiveTrue(postId) >> Optional.of(post)
        1 * pictures.releaseAll(post)
        1 * postRepository.save({ Post p -> !p.isActive }) >> post
    }

    def "B13 the pictures a page shows are the ones PostPictureService resolved for the caller, in one call for the whole page"() {
        given:
        def post = savedPost()
        def resolved = [(postId): [com.sportconnect.social.post.api.dto.PostMediaResponse.builder().id(4L).mediaUrl('u').build()]]
        def caller = UUID.randomUUID()

        when:
        def result = postService.getPostsByIds([postId], caller)

        then:
        1 * postRepository.findByIdInAndIsActiveTrue([postId]) >> [post]
        1 * pictures.resolve([post], caller) >> resolved
        result[postId].media*.id == [4L]
    }
}
