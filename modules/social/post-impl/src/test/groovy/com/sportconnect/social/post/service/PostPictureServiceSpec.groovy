package com.sportconnect.social.post.service

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.group.api.service.GroupService
import com.sportconnect.media.api.model.MediaPurpose
import com.sportconnect.media.api.model.MediaVariant
import com.sportconnect.media.api.service.MediaService
import com.sportconnect.social.post.api.dto.CreatePostRequest
import com.sportconnect.social.post.api.dto.PostType
import com.sportconnect.social.post.entity.Post
import com.sportconnect.social.post.entity.PostMedia
import com.sportconnect.user.api.service.UserFriendService
import spock.lang.Specification
import spock.lang.Subject

/** B13: the picture rules of a post: the bucket rule, who sees a private picture, and the claim/release/move of the pictures. */
class PostPictureServiceSpec extends Specification {

    MediaService mediaService = Mock()
    UserFriendService userFriendService = Mock()
    GroupService groupService = Mock()

    @Subject
    PostPictureService pictures = new PostPictureService(mediaService, userFriendService, groupService)

    UUID author = UUID.randomUUID()
    UUID viewer = UUID.randomUUID()

    private static CreatePostRequest request(List<UUID> mediaIds, List<String> mediaUrls = null) {
        CreatePostRequest.builder().content("c").mediaIds(mediaIds).mediaUrls(mediaUrls).build()
    }

    private static List<UUID> ids(int n) {
        (1..n).collect { UUID.randomUUID() }
    }

    private static PostMedia row(long id, UUID mediaId, int order = 0) {
        PostMedia.builder().id(id).mediaId(mediaId).mediaType("image").displayOrder(order).build()
    }

    private Post post(long id, PostType type, Long sportId, Long groupId, List<PostMedia> media, UUID by = author) {
        Post.builder().id(id).userId(by).postType(type).sportId(sportId).groupId(groupId).media(media).build()
    }

    // ── the bucket rule ──────────────────────────────────────────────────────

    def "the bucket rule follows the sport only: a USER_FEED post with a sport is public, without one private, a group post always private"() {
        expect:
        PostPictureService.arePrivate(type, sport) == isPrivate

        where:
        type                     | sport | isPrivate
        PostType.USER_FEED       | 3L    | false
        PostType.USER_FEED       | null  | true
        PostType.GROUP_POST      | 3L    | true
        PostType.GROUP_POST      | null  | true
    }

    // ── what a request may say ───────────────────────────────────────────────

    def "a request with no mediaIds says nothing about pictures; an empty list says none"() {
        expect:
        pictures.validate(PostType.USER_FEED, request(null)) == null
        pictures.validate(PostType.USER_FEED, request([])) == []
    }

    def "ten pictures are allowed, eleven are POST_MEDIA_LIMIT"() {
        expect:
        pictures.validate(type, request(ids(10))).size() == 10

        when:
        pictures.validate(type, request(ids(11)))

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_MEDIA_LIMIT'

        where:
        type << [PostType.USER_FEED, PostType.GROUP_POST]
    }

    def "raw mediaUrls are refused, a repeated or null id is refused, a broadcast cannot carry pictures"() {
        when:
        pictures.validate(type, req)

        then:
        def e = thrown(BadRequestException)
        e.errorCode == 'POST_MEDIA_NOT_ALLOWED'

        where:
        type                       | req
        PostType.USER_FEED         | request(null, ['https://x/y.jpg'])
        PostType.USER_FEED         | request([UUID.fromString('11111111-1111-1111-1111-111111111111'), UUID.fromString('11111111-1111-1111-1111-111111111111')])
        PostType.USER_FEED         | request([UUID.randomUUID(), null])
        PostType.GROUP_BROADCAST   | request([UUID.randomUUID()])
    }

    def "a post type that can never be created is left for the caller's own refusal, and an empty list on a broadcast is fine"() {
        expect:
        pictures.validate(PostType.GROUP_SYSTEM, request(ids(2))).size() == 2
        pictures.validate(PostType.GROUP_BROADCAST, request([])) == []
    }

    // ── moving before the transaction ────────────────────────────────────────

    def "alignBuckets moves each picture for its owner, in order, and stops at the first failure"() {
        given:
        def list = ids(3)

        when:
        pictures.alignBuckets(author, list, true)

        then:
        1 * mediaService.changeBucket(list[0], author, true)
        1 * mediaService.changeBucket(list[1], author, true)
        1 * mediaService.changeBucket(list[2], author, true)

        when:
        pictures.alignBuckets(author, list, false)

        then:
        1 * mediaService.changeBucket(list[0], author, false)
        1 * mediaService.changeBucket(list[1], author, false) >> { throw new IllegalStateException("store down") }
        0 * mediaService.changeBucket(list[2], _, _)
        thrown(IllegalStateException)
    }

    // ── claim, release, reorder ──────────────────────────────────────────────

    def "replace claims a new picture with either post purpose, releases a removed one and reorders a kept one"() {
        given:
        def keep = UUID.randomUUID()
        def drop = UUID.randomUUID()
        def added = UUID.randomUUID()
        def keepRow = row(1, keep, 0)
        def dropRow = row(2, drop, 1)
        def p = post(7, PostType.USER_FEED, 3L, null, [keepRow, dropRow])

        when:
        pictures.replace(p, author, [added, keep])

        then:
        1 * mediaService.release(drop)
        1 * mediaService.claim(added, author, [MediaPurpose.POST_PUBLIC, MediaPurpose.POST_PRIVATE] as Set)
        0 * mediaService.claim(keep, _, _)
        p.media*.mediaId.toSet() == [keep, added].toSet()
        keepRow.displayOrder == 1
        p.media.find { it.mediaId == added }.displayOrder == 0
        p.media.find { it.mediaId == added }.mediaType == 'image'
        !p.media.contains(dropRow)
    }

    def "replace leaves a legacy row (a stored URL, no media id) alone"() {
        given:
        def legacy = PostMedia.builder().id(5).mediaUrl('https://old/pic.jpg').mediaType('image').displayOrder(0).build()
        def p = post(7, PostType.USER_FEED, 3L, null, [legacy])

        when:
        pictures.replace(p, author, [])

        then:
        0 * mediaService.release(_)
        p.media == [legacy]
    }

    def "a claim that fails (not yours, not ready, already used) propagates and is not swallowed"() {
        given:
        def p = post(7, PostType.USER_FEED, 3L, null, [])
        def id = UUID.randomUUID()
        mediaService.claim(id, author, _ as Set) >> { throw new ConflictException('MEDIA_ALREADY_USED', 'used', null) }

        when:
        pictures.replace(p, author, [id])

        then:
        thrown(ConflictException)
    }

    def "releaseAll releases every picture of the post and nothing for a legacy row"() {
        given:
        def a = UUID.randomUUID()
        def b = UUID.randomUUID()
        def legacy = PostMedia.builder().id(5).mediaUrl('https://old/pic.jpg').mediaType('image').build()
        def p = post(7, PostType.GROUP_POST, null, 4L, [row(1, a), row(2, b), legacy])

        when:
        pictures.releaseAll(p)

        then:
        1 * mediaService.release(a)
        1 * mediaService.release(b)
        0 * mediaService.release(_)
    }

    def "mediaIdsOf lists the picture ids in order and skips legacy rows"() {
        given:
        def a = UUID.randomUUID()
        def p = post(7, PostType.USER_FEED, 3L, null,
                [PostMedia.builder().id(5).mediaUrl('u').mediaType('image').build(), row(1, a)])

        expect:
        pictures.mediaIdsOf(p) == [a]
    }

    // ── reading: who sees which picture ──────────────────────────────────────

    def "a public sport post's pictures go to anyone, an anonymous reader too, with the full and the thumb URL"() {
        given:
        def m = UUID.randomUUID()
        def p = post(1, PostType.USER_FEED, 3L, null, [row(10, m, 0)])

        when:
        def result = pictures.resolve([p], null)

        then:
        1 * mediaService.getUrls({ it.toSet() == [m].toSet() }, MediaVariant.FULL) >> [(m): 'https://cdn/full.webp']
        1 * mediaService.getUrls({ it.toSet() == [m].toSet() }, MediaVariant.THUMB) >> [(m): 'https://cdn/thumb.webp']
        0 * userFriendService._
        0 * groupService._
        result[1L].size() == 1
        result[1L][0].mediaUrl == 'https://cdn/full.webp'
        result[1L][0].thumbnailUrl == 'https://cdn/thumb.webp'
        result[1L][0].mediaType == 'image'
        result[1L][0].id == 10L
    }

    def "a sportless user post's pictures go to the author and to friends only"() {
        given:
        def m = UUID.randomUUID()
        def p = post(1, PostType.USER_FEED, null, null, [row(10, m)])
        mediaService.getUrls(*_) >> [(m): 'https://signed/x']

        expect: 'the author, with no lookup at all'
        pictures.resolve([p], author).containsKey(1L)

        when: 'a friend'
        def asFriend = pictures.resolve([p], viewer)

        then:
        1 * userFriendService.getAcceptedFriendIds(viewer) >> [author]
        asFriend.containsKey(1L)

        when: 'a stranger'
        def asStranger = pictures.resolve([p], viewer)

        then:
        1 * userFriendService.getAcceptedFriendIds(viewer) >> [UUID.randomUUID()]
        !asStranger.containsKey(1L)

        when: 'an anonymous reader'
        def asAnonymous = pictures.resolve([p], null)

        then:
        0 * userFriendService._
        !asAnonymous.containsKey(1L)
    }

    def "a group post's pictures go to its author and its members only"() {
        given:
        def m = UUID.randomUUID()
        def p = post(1, PostType.GROUP_POST, 3L, 44L, [row(10, m)])
        mediaService.getUrls(*_) >> [(m): 'https://signed/x']

        when:
        def member = pictures.resolve([p], viewer)

        then:
        1 * groupService.getActiveGroupIdsForMember(viewer) >> [44L, 9L]
        member.containsKey(1L)

        when:
        def outsider = pictures.resolve([p], viewer)

        then:
        1 * groupService.getActiveGroupIdsForMember(viewer) >> [9L]
        !outsider.containsKey(1L)

        expect: 'a group post of the viewer needs no lookup'
        pictures.resolve([p], author).containsKey(1L)
    }

    def "a whole page costs two URL calls, one friends call and one groups call, whatever its size"() {
        given:
        def m1 = UUID.randomUUID()
        def m2 = UUID.randomUUID()
        def m3 = UUID.randomUUID()
        def m4 = UUID.randomUUID()
        def posts = [
                post(1, PostType.USER_FEED, 3L, null, [row(10, m1)]),
                post(2, PostType.USER_FEED, null, null, [row(11, m2)]),
                post(3, PostType.USER_FEED, null, null, [row(12, m3)], UUID.randomUUID()),
                post(4, PostType.GROUP_POST, 3L, 44L, [row(13, m4)], UUID.randomUUID()),
                post(5, PostType.USER_FEED, 3L, null, [])]

        when:
        def result = pictures.resolve(posts, viewer)

        then:
        1 * userFriendService.getAcceptedFriendIds(viewer) >> [author]
        1 * groupService.getActiveGroupIdsForMember(viewer) >> [44L]
        1 * mediaService.getUrls({ it.toSet() == [m1, m2, m4].toSet() }, MediaVariant.FULL) >>
                [(m1): 'f1', (m2): 'f2', (m4): 'f4']
        1 * mediaService.getUrls({ it.toSet() == [m1, m2, m4].toSet() }, MediaVariant.THUMB) >>
                [(m1): 't1', (m2): 't2', (m4): 't4']
        result.keySet() == [1L, 2L, 4L].toSet()
    }

    def "a picture the media module no longer has a URL for is left out, and a post left with none is absent"() {
        given:
        def gone = UUID.randomUUID()
        def kept = UUID.randomUUID()
        def p = post(1, PostType.USER_FEED, 3L, null, [row(10, gone, 0), row(11, kept, 1)])
        def q = post(2, PostType.USER_FEED, 3L, null, [row(12, UUID.randomUUID())])
        mediaService.getUrls(*_) >> { ids, variant -> [(kept): 'u'] }

        when:
        def result = pictures.resolve([p, q], viewer)

        then:
        result[1L]*.id == [11L]
        !result.containsKey(2L)
    }

    def "a legacy row keeps the URLs it was stored with and is not filtered"() {
        given:
        def legacy = PostMedia.builder().id(5).mediaUrl('https://old/pic.jpg').thumbnailUrl('https://old/t.jpg')
                .mediaType('image').displayOrder(0).build()
        def p = post(1, PostType.USER_FEED, null, null, [legacy])

        when:
        def result = pictures.resolve([p], null)

        then:
        0 * mediaService.getUrls(*_)
        result[1L][0].mediaUrl == 'https://old/pic.jpg'
        result[1L][0].thumbnailUrl == 'https://old/t.jpg'
    }

    def "an empty page and a page with no pictures make no call at all"() {
        when:
        def none = pictures.resolve([], viewer)
        def noPictures = pictures.resolve([post(1, PostType.USER_FEED, 3L, null, [])], viewer)

        then:
        0 * mediaService._
        0 * userFriendService._
        0 * groupService._
        none.isEmpty()
        noPictures.isEmpty()
    }
}
