package com.sportconnect.group.service

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.ResourceNotFoundException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.group.api.dto.*
import com.sportconnect.group.entity.*
import com.sportconnect.group.repository.*
import com.sportconnect.reference.api.service.ReferenceService
import com.sportconnect.social.post.api.dto.PostResponse
import com.sportconnect.social.post.api.dto.PostType
import com.sportconnect.social.post.api.dto.SystemCode
import com.sportconnect.social.post.api.service.PostService
import com.sportconnect.sport.api.dto.SportResponse
import com.sportconnect.sport.api.service.SportService
import com.sportconnect.sport.api.service.UserSportProfileService
import com.sportconnect.user.api.dto.UserResponse
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserFriendService
import com.sportconnect.user.api.service.UserService
import org.springframework.data.domain.Page
import org.springframework.data.domain.PageImpl
import org.springframework.data.domain.Pageable
import org.springframework.data.domain.PageRequest
import org.springframework.data.redis.connection.stream.MapRecord
import org.springframework.data.redis.core.StreamOperations
import org.springframework.data.redis.core.StringRedisTemplate
import com.sportconnect.group.api.service.GroupFundService
import spock.lang.Specification
import spock.lang.Subject

import java.time.Instant
import java.time.temporal.ChronoUnit

class GroupServiceImplSpec extends Specification {

    GroupRepository groupRepository = Mock()
    GroupMemberRepository groupMemberRepository = Mock()
    GroupJoinRequestRepository joinRequestRepository = Mock()
    GroupSettingsRepository groupSettingsRepository = Mock()
    GroupRoleRepository groupRoleRepository = Mock()
    GroupTypeRepository groupTypeRepository = Mock()
    UserService userService = Mock()
    UserFriendService userFriendService = Mock()
    SportService sportService = Mock()
    UserSportProfileService userSportProfileService = Mock()
    PostService postService = Mock()
    GroupPinnedPostRepository pinnedPostRepository = Mock()
    GroupInvitationRepository invitationRepository = Mock()
    GroupInvitationInviterRepository invitationInviterRepository = Mock()
    StringRedisTemplate stringRedisTemplate = Mock()
    // B29: the leave and remove guard of the group fund
    GroupFundService groupFundService = Mock()
    GroupMembershipEventPublisher membershipEvents = Mock()
    com.sportconnect.media.api.service.MediaService mediaService = Mock()
    GroupPictures groupPictures = new GroupPictures(mediaService)
    // B25: the timezone of region 1; every response now carries a derived timezone.
    ReferenceService referenceService = Mock {
        getRegionTimezones(_) >> [(1L): 'Asia/Ho_Chi_Minh']
    }
    // Real instance, not a Mock() — a pure value-converter with no side effects, and using the
    // real one lets tests assert on the actual serialized payload publishDomainEvent produces.
    ObjectMapper objectMapper = new ObjectMapper()

    @Subject
    GroupServiceImpl groupService = new GroupServiceImpl(
            groupRepository,
            groupMemberRepository,
            joinRequestRepository,
            groupSettingsRepository,
            groupRoleRepository,
            groupTypeRepository,
            userService,
            userFriendService,
            sportService,
            userSportProfileService,
            postService,
            pinnedPostRepository,
            invitationRepository,
            invitationInviterRepository,
            stringRedisTemplate,
            objectMapper,
            referenceService,
            groupFundService,
            membershipEvents,
            groupPictures)

    // A7: createGroup now resolves the sport before the profile gate, so every createGroup
    // test has to stub SportService. Two fixtures cover the only distinction that matters.
    SportResponse activeSport = SportResponse.builder().id(1L).name("Badminton").isActive(true).build()

    UUID userId = UUID.randomUUID()
    UUID otherUserId = UUID.randomUUID()
    Group testGroup
    GroupRole ownerRole
    GroupRole adminRole
    GroupRole memberRole
    GroupType defaultGroupType
    UserSummaryResponse testUser

    def setup() {
        // Default every test's group to active — isGroupOwner/isGroupAdmin/isGroupMember (B18) all
        // gate on this first. Tests exercising the soft-deleted-group path override this per-test
        // with a more specific stub, which Spock resolves in declaration order (last wins).
        groupRepository.existsByIdAndIsActiveTrue(_) >> true

        testUser = UserSummaryResponse.builder()
                .id(userId)
                .fullName("Test User")
                .build()

        testGroup = Group.builder().countryId(1L).regionId(1L)
                .id(1L)
                .sportId(1L)
                .groupName("Test Group")
                .description("Test Description")
                .isPrivate(false)
                .isActive(true)
                .createdBy(userId)
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build()

        ownerRole = GroupRole.builder()
                .id(1)
                .roleName("group_owner")
                .level(3)
                .build()

        adminRole = GroupRole.builder()
                .id(2)
                .roleName("group_admin")
                .level(2)
                .build()

        memberRole = GroupRole.builder()
                .id(3)
                .roleName("group_member")
                .level(1)
                .build()

        defaultGroupType = GroupType.builder()
                .id(1L)
                .typeName("DEFAULT")
                .maxMembers(50)
                .build()
    }

    def "createGroup should create group successfully"() {
        given: "a create group request with a sport the user has a profile for"
        def request = CreateGroupRequest.builder()
                .sportId(1L)
                .groupName("New Group")
                .description("New Description")
                .isPrivate(false)
                .build()

        when: "creating a group"
        def response = groupService.createGroup(userId, request)

        then: "group is created"
        1 * groupRepository.existsByGroupName(request.groupName) >> false
        1 * sportService.requireActiveSportById(1L) >> activeSport
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 1L) >> true
        1 * userService.getUserById(userId) >> UserResponse.builder().id(userId).countryId(1L).regionId(1L).build()
        1 * referenceService.requireValidSelection(1L, 1L)
        1 * groupRepository.save({ Group g -> g.countryId == 1L && g.regionId == 1L }) >> testGroup
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.save(_ as GroupMember) >> new GroupMember()
        1 * groupTypeRepository.findByTypeName("DEFAULT") >> Optional.of(defaultGroupType)
        1 * groupSettingsRepository.save({ GroupSettings s -> s.groupTypeId == defaultGroupType.id }) >> new GroupSettings()
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >>
                Optional.of(GroupMember.builder().roleId(ownerRole.id).build())
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)

        and: "response is correct"
        response != null
        response.id == testGroup.id
        response.groupName == testGroup.groupName
    }

    // ---------------------------------------------------------------- B25: a group's country and region

    def stubCreateBasics() {
        sportService.requireActiveSportById(1L) >> activeSport
        userSportProfileService.hasActiveProfileForActiveSport(userId, 1L) >> true
        groupRepository.existsByGroupName(_) >> false
    }

    def "createGroup uses the country and region that were sent and does not read the owner's"() {
        given:
        stubCreateBasics()
        def request = CreateGroupRequest.builder().sportId(1L).groupName("Geo Group").countryId(7L).regionId(70L).build()

        when:
        def response = groupService.createGroup(userId, request)

        then:
        0 * userService.getUserById(_)
        1 * referenceService.requireValidSelection(7L, 70L)
        1 * groupRepository.save({ Group g -> g.countryId == 7L && g.regionId == 70L }) >> testGroup
        _ * groupRoleRepository.findByRoleName(_) >> Optional.of(ownerRole)
        _ * groupMemberRepository.save(_) >> new GroupMember()
        _ * groupTypeRepository.findByTypeName(_) >> Optional.of(defaultGroupType)
        _ * groupSettingsRepository.save(_) >> new GroupSettings()
        _ * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        _ * groupMemberRepository.countByGroupId(_) >> 1L
        _ * groupMemberRepository.findByGroupIdAndUserId(_, _) >> Optional.of(GroupMember.builder().roleId(ownerRole.id).build())
        _ * groupRoleRepository.findById(_) >> Optional.of(ownerRole)
        response.countryId == testGroup.countryId
        response.regionId == testGroup.regionId
        response.timezone == 'Asia/Ho_Chi_Minh'
    }

    def "createGroup refuses a group when the owner has no country and region and none was sent"() {
        given:
        stubCreateBasics()
        def request = CreateGroupRequest.builder().sportId(1L).groupName("Geo Group").build()

        when:
        groupService.createGroup(userId, request)

        then:
        1 * userService.getUserById(userId) >> UserResponse.builder().id(userId).countryId(1L).build()
        0 * groupRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == "GROUP_GEO_REQUIRED"
    }

    def "createGroup refuses only a country or only a region"() {
        given:
        stubCreateBasics()
        def request = CreateGroupRequest.builder().sportId(1L).groupName("Geo Group").countryId(countryId).regionId(regionId).build()

        when:
        groupService.createGroup(userId, request)

        then:
        0 * groupRepository.save(_)
        0 * referenceService.requireValidSelection(_, _)
        def e = thrown(BadRequestException)
        e.errorCode == "GROUP_GEO_INCOMPLETE"

        where:
        countryId | regionId
        1L        | null
        null      | 1L
    }

    def "createGroup writes nothing when the reference module rejects the selection"() {
        given:
        stubCreateBasics()
        def request = CreateGroupRequest.builder().sportId(1L).groupName("Geo Group").countryId(1L).regionId(99L).build()

        when:
        groupService.createGroup(userId, request)

        then:
        1 * referenceService.requireValidSelection(1L, 99L) >> { throw new BadRequestException("REGION_UNKNOWN", "no", null) }
        0 * groupRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == "REGION_UNKNOWN"
    }

    def "updateGroup changes the country and region together, validated, for the owner"() {
        given:
        def request = UpdateGroupRequest.builder().countryId(7L).regionId(70L).build()
        def ownerMember = GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when:
        groupService.updateGroup(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        1 * referenceService.requireValidSelection(7L, 70L)
        1 * groupRepository.save({ Group g -> g.countryId == 7L && g.regionId == 70L }) >> testGroup
        _ * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        _ * groupMemberRepository.countByGroupId(_) >> 1L
        _ * groupRoleRepository.findById(_) >> Optional.of(ownerRole)
    }

    def "updateGroup refuses a lone country or region and changes nothing"() {
        given:
        def request = UpdateGroupRequest.builder().regionId(70L).build()
        def ownerMember = GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when:
        groupService.updateGroup(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName(_) >> Optional.of(ownerRole)
        _ * groupRoleRepository.findById(_) >> Optional.of(ownerRole)
        0 * groupRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == "GROUP_GEO_INCOMPLETE"
        testGroup.regionId == 1L
    }

    def "createGroup should throw BadRequestException when the sport is deactivated"() {
        given: "a create group request naming a sport an admin has deactivated"
        def request = CreateGroupRequest.builder()
                .sportId(1L)
                .groupName("New Group")
                .isPrivate(false)
                .build()

        when: "creating a group"
        groupService.createGroup(userId, request)

        then: "a deactivated sport is indistinguishable from a missing one (A7)"
        1 * groupRepository.existsByGroupName(request.groupName) >> false
        1 * sportService.requireActiveSportById(1L) >> { throw new ResourceNotFoundException("Sport", "id", 1L) }
        0 * userSportProfileService.hasActiveProfileForActiveSport(_, _)

        and: "nothing is persisted"
        0 * groupRepository.save(_)
        0 * groupMemberRepository.save(_)

        and: "it surfaces as not-found, not as the user lacking a profile"
        thrown(ResourceNotFoundException)
    }

    def "createGroup should throw BadRequestException when user has no sport profile"() {
        given: "a request for a sport the user has no profile for"
        def request = CreateGroupRequest.builder()
                .sportId(99L)
                .groupName("New Group")
                .build()

        when: "trying to create group"
        groupService.createGroup(userId, request)

        then: "name check passes but sport profile check fails"
        1 * groupRepository.existsByGroupName(request.groupName) >> false
        1 * sportService.requireActiveSportById(99L) >> SportResponse.builder().id(99L).name("Squash").isActive(true).build()
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 99L) >> false
        0 * groupRepository.save(_ as Group)

        and: "exception is thrown"
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_SPORT_PROFILE_REQUIRED'
    }

    def "createGroup should throw BadRequestException when group name already exists"() {
        given: "a request with existing group name"
        def request = CreateGroupRequest.builder()
                .sportId(1L)
                .groupName("Existing Group")
                .build()

        when: "trying to create group"
        groupService.createGroup(userId, request)

        then: "group name exists"
        1 * groupRepository.existsByGroupName(request.groupName) >> true
        0 * groupRepository.save(_ as Group)

        and: "exception is thrown"
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_NAME_TAKEN'
    }

    def "getGroup should return group when found with pinned posts"() {
        given: "a pinned post"
        def pin = GroupPinnedPost.builder()
                .postId(10L).groupId(testGroup.id).pinnedBy(userId)
                .pinnedAt(Instant.now()).build()
        def pinnedPostResponse = PostResponse.builder().id(10L).groupId(testGroup.id)
                .postType(PostType.GROUP_POST).content("Pinned content").build()

        when: "getting a group"
        def response = groupService.getGroup(testGroup.id, userId)

        then: "group is retrieved with pinned posts"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 5L
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >>
                Optional.of(GroupMember.builder().roleId(memberRole.id).build())
        1 * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        1 * pinnedPostRepository.findTop3ByGroupIdOrderByPinnedAtDesc(testGroup.id) >> [pin]
        1 * postService.getPostsByIds([10L], userId) >> [(10L): pinnedPostResponse]

        and: "response is correct"
        response != null
        response.id == testGroup.id
        response.memberCount == 5
        response.pinnedPosts.size() == 1
        response.pinnedPosts[0].id == 10L
    }

    def "getGroup should throw NotFoundException when group not found"() {
        when: "getting non-existent group"
        groupService.getGroup(999L, userId)

        then: "group not found"
        1 * groupRepository.findByIdAndIsActiveTrue(999L) >> Optional.empty()

        and: "exception is thrown"
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    // A9 — privacy/membership check on getGroup

    def "getGroup should throw BadRequestException when group is private and caller is not a member"() {
        given: "a private group"
        testGroup.isPrivate = true
        def privateGroup = testGroup

        when: "a non-member requests the group"
        groupService.getGroup(privateGroup.id, otherUserId)

        then: "membership is checked and denied"
        1 * groupRepository.findByIdAndIsActiveTrue(privateGroup.id) >> Optional.of(privateGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(privateGroup.id, otherUserId) >> false

        and: "exception is thrown before any response data is built"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_PRIVATE'
        0 * userService.getUserSummariesByIds(_)
        0 * pinnedPostRepository.findTop3ByGroupIdOrderByPinnedAtDesc(_)
    }

    def "getGroup should throw BadRequestException when group is private and caller is anonymous"() {
        given: "a private group"
        testGroup.isPrivate = true
        def privateGroup = testGroup

        when: "an unauthenticated caller requests the group"
        groupService.getGroup(privateGroup.id, null)

        then: "denied without a membership lookup"
        1 * groupRepository.findByIdAndIsActiveTrue(privateGroup.id) >> Optional.of(privateGroup)
        0 * groupMemberRepository.existsByGroupIdAndUserId(_, _)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_PRIVATE'
    }

    def "getGroup should return group when private and caller is a member"() {
        given: "a private group and a pinned post"
        testGroup.isPrivate = true
        def privateGroup = testGroup
        def pin = GroupPinnedPost.builder()
                .postId(10L).groupId(privateGroup.id).pinnedBy(userId)
                .pinnedAt(Instant.now()).build()
        def pinnedPostResponse = PostResponse.builder().id(10L).groupId(privateGroup.id)
                .postType(PostType.GROUP_POST).content("Pinned content").build()

        when: "a member requests the group"
        def response = groupService.getGroup(privateGroup.id, userId)

        then: "membership is confirmed and full details are returned"
        1 * groupRepository.findByIdAndIsActiveTrue(privateGroup.id) >> Optional.of(privateGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(privateGroup.id, userId) >> true
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        1 * groupMemberRepository.countByGroupId(privateGroup.id) >> 5L
        1 * groupMemberRepository.findByGroupIdAndUserId(privateGroup.id, userId) >>
                Optional.of(GroupMember.builder().roleId(memberRole.id).build())
        1 * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        1 * pinnedPostRepository.findTop3ByGroupIdOrderByPinnedAtDesc(privateGroup.id) >> [pin]
        1 * postService.getPostsByIds([10L], userId) >> [(10L): pinnedPostResponse]

        and: "response is correct"
        response != null
        response.pinnedPosts.size() == 1
    }

    def "getGroup should return group when public and caller is not a member"() {
        when: "a non-member requests a public group"
        def response = groupService.getGroup(testGroup.id, otherUserId)

        then: "no membership check is performed and full details are returned"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        0 * groupMemberRepository.existsByGroupIdAndUserId(_, _)
        1 * userService.getUserSummariesByIds(_) >> [(otherUserId): testUser]
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 5L
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.empty()
        1 * pinnedPostRepository.findTop3ByGroupIdOrderByPinnedAtDesc(testGroup.id) >> []
        1 * postService.getPostsByIds([], otherUserId) >> [:]

        and: "response is correct"
        response != null
        response.currentUserRole == null
    }

    def "updateGroup should update group when user is owner or admin"() {
        given: "an update request"
        def request = UpdateGroupRequest.builder()
                .description("Updated Description")
                .build()

        and: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "updating group"
        def response = groupService.updateGroup(testGroup.id, userId, request)

        then: "group is updated"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        1 * groupRepository.save(_ as Group) >> testGroup
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)

        and: "response is returned"
        response != null
    }

    def "updateGroup should throw BadRequestException when user is not owner or admin"() {
        given: "an update request"
        def request = UpdateGroupRequest.builder()
                .description("Updated Description")
                .build()

        and: "user is regular member"
        def regularMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(memberRole.id)
                .build()

        when: "trying to update group"
        groupService.updateGroup(testGroup.id, userId, request)

        then: "user is not authorized"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(regularMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "updateGroup should update group when user is admin"() {
        given: "an update request"
        def request = UpdateGroupRequest.builder()
                .description("Updated Description")
                .build()

        and: "user is admin"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(adminRole.id)
                .build()

        when: "updating group"
        def response = groupService.updateGroup(testGroup.id, userId, request)

        then: "group is updated"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        1 * groupRepository.save(_ as Group) >> testGroup
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)

        and: "response is returned"
        response != null
    }

    def "updateGroup should persist isPrivate when provided"() {
        given: "a request toggling privacy"
        def request = UpdateGroupRequest.builder()
                .isPrivate(true)
                .build()

        and: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "updating group"
        groupService.updateGroup(testGroup.id, userId, request)

        then: "isPrivate is set on the saved group"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        1 * groupRepository.save({ Group g -> g.isPrivate == true }) >> testGroup
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
    }

    def "updateGroup should throw BadRequestException when new group name already exists"() {
        given: "a request renaming to a name already taken by another group"
        def request = UpdateGroupRequest.builder()
                .groupName("Taken Name")
                .build()

        and: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "updating group"
        groupService.updateGroup(testGroup.id, userId, request)

        then: "the pre-check catches the conflict"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * groupRepository.existsByGroupName("Taken Name") >> true
        0 * groupRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_NAME_TAKEN'
    }

    def "updateGroup should translate a concurrent groupName conflict at save-time into BadRequestException"() {
        given: "a rename that passes the pre-check but loses a race to a concurrent rename"
        def request = UpdateGroupRequest.builder()
                .groupName("Racing Name")
                .build()

        and: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "updating group"
        groupService.updateGroup(testGroup.id, userId, request)

        then: "the pre-check passes, but the DB unique constraint catches the race at save time"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * groupRepository.existsByGroupName("Racing Name") >> false
        1 * groupRepository.save(_ as Group) >> { throw new org.springframework.dao.DataIntegrityViolationException("duplicate key") }

        and: "translated into the same friendly error the pre-check would have thrown"
        ConflictException ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_NAME_TAKEN'
        ex.message == "Group name already exists"
    }

    def "deleteGroup should soft delete group when user is owner"() {
        given: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "deleting group"
        groupService.deleteGroup(testGroup.id, userId)

        then: "group is soft deleted"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupRepository.save({ Group g -> !g.isActive }) >> testGroup
    }

    def "deleteGroup should throw BadRequestException when user is not owner"() {
        given: "user is admin"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(adminRole.id)
                .build()

        when: "trying to delete group"
        groupService.deleteGroup(testGroup.id, userId)

        then: "user is not owner"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_OWNER_REQUIRED'
    }

    def "createJoinRequest should create join request successfully"() {
        given: "a join request"
        def request = CreateJoinRequestRequest.builder()
                .groupName("Test Group")
                .message("I want to join")
                .build()

        and: "a saved join request"
        def savedRequest = GroupJoinRequest.builder()
                .id(1L)
                .groupId(testGroup.id)
                .userId(userId)
                .status("pending")
                .message(request.message)
                .createdAt(Instant.now())
                .build()

        and: "group has room under its type cap"
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()

        when: "creating join request"
        def response = groupService.createJoinRequest(userId, request)

        then: "join request is created"
        1 * groupRepository.findByGroupName(request.groupName) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> false
        1 * invitationRepository.findByGroupIdAndInviteeIdAndStatusIn(testGroup.id, userId, ["pending_user"]) >> Optional.empty()
        1 * joinRequestRepository.existsByGroupIdAndUserIdAndStatus(testGroup.id, userId, "pending") >> false
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * joinRequestRepository.save(_ as GroupJoinRequest) >> savedRequest
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        _ * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "response is correct"
        response != null
        response.status == "pending"
    }

    def "createJoinRequest should throw BadRequestException when group is at its member cap"() {
        given: "a join request for a full group"
        def request = CreateJoinRequestRequest.builder()
                .groupName("Test Group")
                .message("I want to join")
                .build()
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()

        when: "creating join request"
        groupService.createJoinRequest(userId, request)

        then: "request is rejected before it is ever persisted"
        1 * groupRepository.findByGroupName(request.groupName) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> false
        1 * invitationRepository.findByGroupIdAndInviteeIdAndStatusIn(testGroup.id, userId, ["pending_user"]) >> Optional.empty()
        1 * joinRequestRepository.existsByGroupIdAndUserIdAndStatus(testGroup.id, userId, "pending") >> false
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> defaultGroupType.maxMembers
        0 * joinRequestRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_MEMBER_CAPACITY_REACHED'
    }

    def "createJoinRequest should throw BadRequestException when user is already member"() {
        given: "a join request"
        def request = CreateJoinRequestRequest.builder()
                .groupName("Test Group")
                .build()

        when: "trying to create join request"
        groupService.createJoinRequest(userId, request)

        then: "user is already member"
        1 * groupRepository.findByGroupName(request.groupName) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true

        and: "exception is thrown"
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_ALREADY_MEMBER'
    }

    def "createJoinRequest should auto-accept a pending_user invitation instead of creating an ordinary pending request (B11 rule 3)"() {
        given: "an invitation already awaiting the requester's response"
        def request = CreateJoinRequestRequest.builder()
                .groupName("Test Group")
                .message("I want to join")
                .build()
        def approverId = UUID.randomUUID()
        def invitation = GroupInvitation.builder()
                .id(7L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(userId)
                .status("pending_user").reviewedBy(approverId).reviewedAt(Instant.now()).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()
        def ownerMember = GroupMember.builder().groupId(testGroup.id).userId(approverId).roleId(ownerRole.id).build()
        def savedJoinRequest = GroupJoinRequest.builder()
                .id(20L).groupId(testGroup.id).userId(userId).status("accepted")
                .message(request.message).reviewedBy(approverId).reviewedAt(Instant.now())
                .createdAt(Instant.now()).build()

        when:
        def response = groupService.createJoinRequest(userId, request)

        then:
        1 * groupRepository.findByGroupName(request.groupName) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> false
        1 * invitationRepository.findByGroupIdAndInviteeIdAndStatusIn(testGroup.id, userId, ["pending_user"]) >> Optional.of(invitation)

        and: "finalizeMembership runs: capacity, member insert, welcome post"
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupRoleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        1 * groupMemberRepository.save({ it.userId == userId && it.roleId == memberRole.id })
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndRoleId(testGroup.id, ownerRole.id) >> [ownerMember]
        1 * postService.createSystemPost(testGroup.id, approverId, _ as String, _ as SystemCode, _ as Map)

        and: "invitation is accepted and the join request is recorded as accepted, crediting the invitation's approver"
        1 * invitationRepository.save({ it.status == "accepted" })
        1 * joinRequestRepository.save({ it.status == "accepted" && it.reviewedBy == approverId }) >> savedJoinRequest
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        1 * userService.getUserSummariesByIds([userId, otherUserId]) >> [(userId): testUser, (otherUserId): testUser]
        1 * userService.getUserSummariesByIds([userId, approverId]) >> [(userId): testUser, (approverId): testUser]

        and: "no ordinary pending join request is ever created"
        0 * joinRequestRepository.existsByGroupIdAndUserIdAndStatus(_, _, _)

        and: "response reflects the already-accepted state"
        response.status == "accepted"
        response.reviewedBy == approverId
    }

    def "acceptJoinRequest should accept request when user is admin or owner"() {
        given: "a pending join request"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L)
                .groupId(testGroup.id)
                .userId(otherUserId)
                .status("pending")
                .build()

        and: "user is admin"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(adminRole.id)
                .build()

        and: "group has room under its type cap"
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()

        and: "the owner membership, for the welcome post"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when: "accepting join request"
        groupService.acceptJoinRequest(1L, userId)

        then: "request is accepted"
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupRoleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        1 * groupMemberRepository.save(_ as GroupMember)
        1 * joinRequestRepository.save({ GroupJoinRequest req -> req.status == "accepted" })

        and: "welcome post is created, authored by the owner"
        1 * userService.getUserSummariesByIds([otherUserId]) >> [(otherUserId): testUser]
        1 * groupMemberRepository.findByGroupIdAndRoleId(testGroup.id, ownerRole.id) >> [ownerMember]
        1 * postService.createSystemPost(testGroup.id, userId, { it.endsWith("joined the group 👋") && !it.contains("invited by") },
                SystemCode.GROUP_MEMBER_JOINED, { it.keySet() == ["name"] as Set && it.name == testUser.fullName })
    }

    def "acceptJoinRequest should throw BadRequestException when group is at its member cap"() {
        given: "a pending join request"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L)
                .groupId(testGroup.id)
                .userId(otherUserId)
                .status("pending")
                .build()

        and: "user is admin"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(adminRole.id)
                .build()

        and: "group is already at its DEFAULT-type cap"
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()

        when: "accepting join request"
        groupService.acceptJoinRequest(1L, userId)

        then: "request is rejected before any membership row is created"
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> defaultGroupType.maxMembers
        0 * groupMemberRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_MEMBER_CAPACITY_REACHED'
    }

    def "acceptJoinRequest should throw BadRequestException when user is not admin"() {
        given: "a pending join request"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L)
                .groupId(testGroup.id)
                .userId(otherUserId)
                .status("pending")
                .build()

        and: "user is regular member"
        def regularMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(memberRole.id)
                .build()

        when: "trying to accept join request"
        groupService.acceptJoinRequest(1L, userId)

        then: "user is not authorized"
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(regularMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "transferOwnership should transfer ownership successfully"() {
        given: "current owner and new owner"
        def currentOwner = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        def newOwner = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(otherUserId)
                .roleId(memberRole.id)
                .build()

        when: "transferring ownership"
        groupService.transferOwnership(testGroup.id, userId, otherUserId)

        then: "ownership is transferred"
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(currentOwner)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.of(newOwner)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        2 * groupMemberRepository.save(_ as GroupMember)

        and: "roles are swapped"
        newOwner.roleId == ownerRole.id
        currentOwner.roleId == adminRole.id
    }

    def "isGroupOwner should return true when user is owner"() {
        given: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "checking if user is owner"
        def result = groupService.isGroupOwner(testGroup.id, userId)

        then: "user is owner"
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)

        and: "result is true"
        result == true
    }

    def "isGroupOwner should return false when user is not owner"() {
        given: "user is regular member"
        def regularMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(memberRole.id)
                .build()

        when: "checking if user is owner"
        def result = groupService.isGroupOwner(testGroup.id, userId)

        then: "user is not owner"
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(regularMember)

        and: "result is false"
        result == false
    }

    def "isGroupOwner should return false when the group is soft-deleted, even if the user is owner"() {
        when: "checking if user is owner of a soft-deleted group"
        def result = groupService.isGroupOwner(testGroup.id, userId)

        then: "the active check short-circuits before any role lookup"
        1 * groupRepository.existsByIdAndIsActiveTrue(testGroup.id) >> false
        0 * groupRoleRepository.findByRoleName(_)
        0 * groupMemberRepository.findByGroupIdAndUserId(_, _)

        and: "result is false"
        result == false
    }

    def "isGroupAdmin should return true when user is admin"() {
        given: "user is admin"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(adminRole.id)
                .build()

        when: "checking if user is admin"
        def result = groupService.isGroupAdmin(testGroup.id, userId)

        then: "user is admin"
        1 * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)

        and: "result is true"
        result == true
    }

    def "isGroupAdmin should return false when the group is soft-deleted, even if the user is admin"() {
        when: "checking if user is admin of a soft-deleted group"
        def result = groupService.isGroupAdmin(testGroup.id, userId)

        then: "the active check short-circuits before any role lookup"
        1 * groupRepository.existsByIdAndIsActiveTrue(testGroup.id) >> false
        0 * groupRoleRepository.findByRoleName(_)
        0 * groupMemberRepository.findByGroupIdAndUserId(_, _)

        and: "result is false"
        result == false
    }

    def "isGroupMember should return true when user is a member"() {
        when: "checking if user is a member"
        def result = groupService.isGroupMember(testGroup.id, userId)

        then: "membership is confirmed"
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true

        and: "result is true"
        result == true
    }

    def "isGroupMember should return false when the group is soft-deleted, even if the user is a member"() {
        when: "checking membership of a soft-deleted group"
        def result = groupService.isGroupMember(testGroup.id, userId)

        then: "the active check short-circuits before the membership lookup"
        1 * groupRepository.existsByIdAndIsActiveTrue(testGroup.id) >> false
        0 * groupMemberRepository.existsByGroupIdAndUserId(_, _)

        and: "result is false"
        result == false
    }

    // SESSION-GROUP-12: the batch form of isGroupMember (active groups only), used to hide a left group's sessions.
    def "getActiveGroupIdsForMember returns the ids of the user's active groups from one repository call"() {
        when:
        def result = groupService.getActiveGroupIdsForMember(userId)

        then: "one ids-only query for active groups; no per-group lookup, no entity load"
        1 * groupMemberRepository.findActiveGroupIdsByUserId(userId) >> [3L, 8L]
        0 * groupMemberRepository.findByUserId(_)
        0 * groupRepository._

        and:
        result == [3L, 8L]
    }

    def "getActiveGroupIdsForMember is empty for a user in no active group"() {
        when:
        def result = groupService.getActiveGroupIdsForMember(userId)

        then:
        1 * groupMemberRepository.findActiveGroupIdsByUserId(userId) >> []
        result == []
    }

    def "getMemberUserIds returns the ids of every member of an active group in one repository call"() {
        given:
        def ids = [UUID.randomUUID(), UUID.randomUUID()]

        when:
        def result = groupService.getMemberUserIds(testGroup.id)

        then:
        1 * groupMemberRepository.findUserIdsByGroupId(testGroup.id) >> ids
        result == ids
    }

    def "getMemberUserIds returns nothing for a soft-deleted group, without reading its members"() {
        when:
        def result = groupService.getMemberUserIds(testGroup.id)

        then:
        1 * groupRepository.existsByIdAndIsActiveTrue(testGroup.id) >> false
        0 * groupMemberRepository.findUserIdsByGroupId(_)
        result == []
    }

    def "isGroupActive should return true for an active group"() {
        when: "checking group activity"
        def result = groupService.isGroupActive(testGroup.id)

        then:
        1 * groupRepository.existsByIdAndIsActiveTrue(testGroup.id) >> true

        and:
        result == true
    }

    def "isGroupActive should return false for a soft-deleted group"() {
        when: "checking group activity"
        def result = groupService.isGroupActive(testGroup.id)

        then:
        1 * groupRepository.existsByIdAndIsActiveTrue(testGroup.id) >> false

        and:
        result == false
    }

    def "isGroupActive should return false for a non-existent group"() {
        when: "checking group activity"
        def result = groupService.isGroupActive(999L)

        then:
        1 * groupRepository.existsByIdAndIsActiveTrue(999L) >> false

        and:
        result == false
    }

    // ─── searchGroupMembers (B23) ──────────────────────────────────────────────

    private static UserSummaryResponse person(UUID id, String name) {
        UserSummaryResponse.builder().id(id).fullName(name).avatarUrl("a/" + name).build()
    }

    def "searchGroupMembers searches the member ids as the scope and maps id, name and avatar only"() {
        given:
        def second = UUID.randomUUID()

        when:
        def result = groupService.searchGroupMembers(testGroup.id, userId, "bao", 7)

        then:
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupMemberRepository.findUserIdsByGroupId(testGroup.id) >> [userId, second]
        1 * userService.searchUserSummaries([userId, second], "bao", 7) >> [person(second, "Bao Le")]

        and:
        result.size() == 1
        result[0].userId == second
        result[0].fullName == "Bao Le"
        result[0].avatarUrl == "a/Bao Le"
    }

    def "searchGroupMembers is a 404 for an inactive group, before any membership or search"() {
        when:
        groupService.searchGroupMembers(testGroup.id, userId, "bao", null)

        then:
        1 * groupRepository.existsByIdAndIsActiveTrue(testGroup.id) >> false
        0 * groupMemberRepository.existsByGroupIdAndUserId(*_)
        0 * userService.searchUserSummaries(*_)
        def e = thrown(NotFoundException)
        e.errorCode == "GROUP_NOT_FOUND"
    }

    def "searchGroupMembers is a 403 for a caller who is not a member, and never searches"() {
        when:
        groupService.searchGroupMembers(testGroup.id, userId, "bao", null)

        then:
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> false
        0 * userService.searchUserSummaries(*_)
        def e = thrown(ForbiddenException)
        e.errorCode == "GROUP_MEMBER_REQUIRED"
    }

    def "searchGroupMembers sizes: default #expected for #asked, cut to 20, at least 1"() {
        when:
        groupService.searchGroupMembers(testGroup.id, userId, null, asked)

        then:
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupMemberRepository.findUserIdsByGroupId(testGroup.id) >> [userId]
        1 * userService.searchUserSummaries([userId], null, expected) >> []

        where:
        asked | expected
        null  | 5
        1     | 1
        0     | 1
        -3    | 1
        20    | 20
        21    | 20
        500   | 20
    }

    def "searchGroupMembers cuts a long query to 100 characters and leaves a short one alone"() {
        given:
        def tooLong = "a" * 150

        when:
        groupService.searchGroupMembers(testGroup.id, userId, tooLong, null)

        then:
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupMemberRepository.findUserIdsByGroupId(testGroup.id) >> [userId]
        1 * userService.searchUserSummaries([userId], "a" * 100, 5) >> []
    }

    // ─── canManageMembers / canManagePosts (B20: both delegate to the private hasManagerRole,
    // a single findByGroupIdAndUserId + findById(roleId) lookup instead of composing
    // isGroupOwner/isGroupAdmin) ──────────────────────────────────────────────

    def "canManageMembers should return true when user is owner"() {
        given: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when:
        def result = groupService.canManageMembers(testGroup.id, userId)

        then:
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)

        and:
        result == true
    }

    def "canManageMembers should return true when user is admin"() {
        given: "user is admin"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()

        when:
        def result = groupService.canManageMembers(testGroup.id, userId)

        then:
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)

        and:
        result == true
    }

    def "canManageMembers should return false when user is a regular member"() {
        given: "user is a regular member"
        def regularMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()

        when:
        def result = groupService.canManageMembers(testGroup.id, userId)

        then:
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(regularMember)
        1 * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)

        and:
        result == false
    }

    def "canManageMembers should return false when user is not a member"() {
        when:
        def result = groupService.canManageMembers(testGroup.id, userId)

        then: "no membership row, so the role lookup is never reached"
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.empty()
        0 * groupRoleRepository.findById(_)

        and:
        result == false
    }

    def "canManageMembers should return false when the group is soft-deleted, even if the user would otherwise qualify"() {
        when:
        def result = groupService.canManageMembers(testGroup.id, userId)

        then: "the active check short-circuits before any membership/role lookup"
        1 * groupRepository.existsByIdAndIsActiveTrue(testGroup.id) >> false
        0 * groupMemberRepository.findByGroupIdAndUserId(_, _)
        0 * groupRoleRepository.findById(_)

        and:
        result == false
    }

    def "canManagePosts should return true when user is owner"() {
        given: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when:
        def result = groupService.canManagePosts(testGroup.id, userId)

        then:
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)

        and:
        result == true
    }

    def "canManagePosts should return true when user is admin"() {
        given: "user is admin"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()

        when:
        def result = groupService.canManagePosts(testGroup.id, userId)

        then:
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)

        and:
        result == true
    }

    def "canManagePosts should return false when user is a regular member"() {
        given: "user is a regular member"
        def regularMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()

        when:
        def result = groupService.canManagePosts(testGroup.id, userId)

        then:
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(regularMember)
        1 * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)

        and:
        result == false
    }

    def "canManagePosts should return false when user is not a member"() {
        when:
        def result = groupService.canManagePosts(testGroup.id, userId)

        then: "no membership row, so the role lookup is never reached"
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.empty()
        0 * groupRoleRepository.findById(_)

        and:
        result == false
    }

    def "canManagePosts should return false when the group is soft-deleted, even if the user would otherwise qualify"() {
        when:
        def result = groupService.canManagePosts(testGroup.id, userId)

        then: "the active check short-circuits before any membership/role lookup"
        1 * groupRepository.existsByIdAndIsActiveTrue(testGroup.id) >> false
        0 * groupMemberRepository.findByGroupIdAndUserId(_, _)
        0 * groupRoleRepository.findById(_)

        and:
        result == false
    }

    def "getUserGroups should return page of user's groups"() {
        given: "user's group memberships"
        def pageable = PageRequest.of(0, 10)
        def membership = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(memberRole.id)
                .build()

        def memberships = new PageImpl<>([membership])

        when: "getting user groups"
        def result = groupService.getUserGroups(userId, pageable)

        then: "groups are retrieved"
        1 * groupMemberRepository.findByUserIdAndGroupIsActiveTrue(userId, pageable) >> memberships
        // page-level batching: one findGroupsWithMemberCounts call, one getUsersByIds call, one findAllById call
        1 * groupRepository.findGroupsWithMemberCounts([testGroup.id]) >> [[testGroup, 1L] as Object[]]
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): testUser]
        1 * groupRoleRepository.findAllById([memberRole.id]) >> [memberRole]

        and: "result contains groups"
        result != null
        result.totalElements == 1
    }

    def "getGroupInfo should return full info when group is public"() {
        given: "a public group with rules and schedule"
        def groupWithInfo = Group.builder().countryId(1L).regionId(1L)
                .id(1L)
                .groupName("Test Group")
                .description("A group about testing")
                .avatarUrl("https://example.com/avatar.png")
                .coverUrl("https://example.com/cover.png")
                .rules("No spamming")
                .schedule("Every Sunday 9am")
                .isPrivate(false)
                .isActive(true)
                .createdBy(userId)
                .updatedAt(Instant.now())
                .build()

        when: "getting group info"
        def result = groupService.getGroupInfo(1L, otherUserId)

        then: "group is found and full info is returned"
        1 * groupRepository.findByIdAndIsActiveTrue(1L) >> Optional.of(groupWithInfo)
        0 * groupMemberRepository.existsByGroupIdAndUserId(_, _)

        and: "result contains correct fields"
        result != null
        result.groupId == 1L
        result.groupName == "Test Group"
        result.isPrivate == false
        result.description == "A group about testing"
        result.avatarUrl == "https://example.com/avatar.png"
        result.coverUrl == "https://example.com/cover.png"
        result.rules == "No spamming"
        result.schedule == "Every Sunday 9am"
    }

    def "getGroupInfo should throw NotFoundException when group does not exist"() {
        when: "getting info for a non-existent group"
        groupService.getGroupInfo(999L, userId)

        then: "group not found"
        1 * groupRepository.findByIdAndIsActiveTrue(999L) >> Optional.empty()

        and: "exception is thrown"
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "getGroupInfo should return only groupName and isPrivate when group is private and caller is not a member"() {
        given: "a private group"
        testGroup.isPrivate = true
        def privateGroup = testGroup

        when: "a non-member requests the group's info"
        def result = groupService.getGroupInfo(privateGroup.id, otherUserId)

        then: "membership is checked and denied"
        1 * groupRepository.findByIdAndIsActiveTrue(privateGroup.id) >> Optional.of(privateGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(privateGroup.id, otherUserId) >> false

        and: "only the stub fields are populated"
        result.groupId == privateGroup.id
        result.groupName == privateGroup.groupName
        result.isPrivate == true
        result.description == null
        result.avatarUrl == null
        result.coverUrl == null
        result.rules == null
        result.schedule == null
        result.updatedAt == null
    }

    def "getGroupInfo should return only groupName and isPrivate when group is private and caller is anonymous"() {
        given: "a private group"
        testGroup.isPrivate = true
        def privateGroup = testGroup

        when: "an unauthenticated caller requests the group's info"
        def result = groupService.getGroupInfo(privateGroup.id, null)

        then: "denied without a membership lookup"
        1 * groupRepository.findByIdAndIsActiveTrue(privateGroup.id) >> Optional.of(privateGroup)
        0 * groupMemberRepository.existsByGroupIdAndUserId(_, _)

        and: "only the stub fields are populated"
        result.groupName == privateGroup.groupName
        result.isPrivate == true
        result.rules == null
    }

    def "getGroupInfo should return full info when group is private and caller is a member"() {
        given: "a private group"
        testGroup.isPrivate = true
        testGroup.rules = "Be respectful"
        def privateGroup = testGroup

        when: "a member requests the group's info"
        def result = groupService.getGroupInfo(privateGroup.id, userId)

        then: "membership is confirmed and full info is returned"
        1 * groupRepository.findByIdAndIsActiveTrue(privateGroup.id) >> Optional.of(privateGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(privateGroup.id, userId) >> true

        and: "result contains full fields"
        result.groupId == privateGroup.id
        result.isPrivate == true
        result.rules == "Be respectful"
    }

    def "getGroupGeneralData should return full data when group is public"() {
        given: "a public group with rules and schedule"
        def groupWithInfo = Group.builder().countryId(1L).regionId(1L)
                .id(1L)
                .groupName("Test Group")
                .description("A group about testing")
                .avatarUrl("https://example.com/avatar.png")
                .coverUrl("https://example.com/cover.png")
                .rules("No spamming")
                .schedule("Every Sunday 9am")
                .isPrivate(false)
                .isActive(true)
                .createdBy(userId)
                .updatedAt(Instant.now())
                .build()

        when: "getting group general data"
        def result = groupService.getGroupGeneralData(1L, otherUserId)

        then: "group is found and full data is returned"
        1 * groupRepository.findByIdAndIsActiveTrue(1L) >> Optional.of(groupWithInfo)
        0 * groupMemberRepository.existsByGroupIdAndUserId(_, _)

        and: "result contains correct fields"
        result != null
        result.groupId == 1L
        result.groupName == "Test Group"
        result.isPrivate == false
        result.description == "A group about testing"
        result.avatarUrl == "https://example.com/avatar.png"
        result.coverUrl == "https://example.com/cover.png"
        result.rules == "No spamming"
        result.schedule == "Every Sunday 9am"
    }

    def "getGroupGeneralData should throw NotFoundException when group does not exist"() {
        when: "getting general data for a non-existent group"
        groupService.getGroupGeneralData(999L, userId)

        then: "group not found"
        1 * groupRepository.findByIdAndIsActiveTrue(999L) >> Optional.empty()

        and: "exception is thrown"
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "getGroupGeneralData should return only groupName and isPrivate when group is private and caller is not a member"() {
        given: "a private group"
        testGroup.isPrivate = true
        def privateGroup = testGroup

        when: "a non-member requests the group's general data"
        def result = groupService.getGroupGeneralData(privateGroup.id, otherUserId)

        then: "membership is checked and denied"
        1 * groupRepository.findByIdAndIsActiveTrue(privateGroup.id) >> Optional.of(privateGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(privateGroup.id, otherUserId) >> false

        and: "only the stub fields are populated"
        result.groupId == privateGroup.id
        result.groupName == privateGroup.groupName
        result.isPrivate == true
        result.description == null
        result.avatarUrl == null
        result.coverUrl == null
        result.rules == null
        result.schedule == null
        result.updatedAt == null
    }

    def "getGroupGeneralData should return only groupName and isPrivate when group is private and caller is anonymous"() {
        given: "a private group"
        testGroup.isPrivate = true
        def privateGroup = testGroup

        when: "an unauthenticated caller requests the group's general data"
        def result = groupService.getGroupGeneralData(privateGroup.id, null)

        then: "denied without a membership lookup"
        1 * groupRepository.findByIdAndIsActiveTrue(privateGroup.id) >> Optional.of(privateGroup)
        0 * groupMemberRepository.existsByGroupIdAndUserId(_, _)

        and: "only the stub fields are populated"
        result.groupName == privateGroup.groupName
        result.isPrivate == true
        result.rules == null
    }

    def "getGroupGeneralData should return full data when group is private and caller is a member"() {
        given: "a private group"
        testGroup.isPrivate = true
        testGroup.rules = "Be respectful"
        def privateGroup = testGroup

        when: "a member requests the group's general data"
        def result = groupService.getGroupGeneralData(privateGroup.id, userId)

        then: "membership is confirmed and full data is returned"
        1 * groupRepository.findByIdAndIsActiveTrue(privateGroup.id) >> Optional.of(privateGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(privateGroup.id, userId) >> true

        and: "result contains full fields"
        result.groupId == privateGroup.id
        result.isPrivate == true
        result.rules == "Be respectful"
    }

    def "updateGroupGeneralData should update group when user is owner"() {
        given: "a request with rules and schedule"
        def request = UpdateGroupGeneralDataRequest.builder()
                .rules("Be respectful")
                .schedule("Weekends only")
                .build()

        and: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "updating general data"
        def response = groupService.updateGroupGeneralData(testGroup.id, userId, request)

        then: "group is found, permission is checked, and rules/schedule are saved"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRepository.save({ Group g -> g.rules == "Be respectful" && g.schedule == "Weekends only" }) >> testGroup

        and: "response is returned"
        response != null
    }

    def "updateGroupGeneralData should update group when user is admin"() {
        given: "a request updating the description"
        def request = UpdateGroupGeneralDataRequest.builder()
                .description("Updated description")
                .build()

        and: "user is admin"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(adminRole.id)
                .build()

        when: "updating general data"
        def response = groupService.updateGroupGeneralData(testGroup.id, userId, request)

        then: "group is updated"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        1 * groupRepository.save({ Group g -> g.description == "Updated description" }) >> testGroup

        and: "response is returned"
        response != null
    }

    def "updateGroupGeneralData should throw BadRequestException when user is a regular member"() {
        given: "a request with a new description"
        def request = UpdateGroupGeneralDataRequest.builder()
                .description("Updated description")
                .build()

        and: "user is a regular member"
        def regularMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(memberRole.id)
                .build()

        when: "trying to update general data"
        groupService.updateGroupGeneralData(testGroup.id, userId, request)

        then: "user is not authorized"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(regularMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        0 * groupRepository.save(_ as Group)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "updateGroupGeneralData should throw NotFoundException when group does not exist"() {
        given: "a request"
        def request = UpdateGroupGeneralDataRequest.builder().description("Updated description").build()

        when: "trying to update general data for a non-existent group"
        groupService.updateGroupGeneralData(999L, userId, request)

        then: "group not found"
        1 * groupRepository.findByIdAndIsActiveTrue(999L) >> Optional.empty()
        0 * groupRepository.save(_ as Group)

        and: "exception is thrown"
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "updateGroupGeneralData should throw BadRequestException when new group name already exists"() {
        given: "a request renaming to a name already taken by another group"
        def request = UpdateGroupGeneralDataRequest.builder()
                .groupName("Taken Name")
                .build()

        and: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "trying to update general data"
        groupService.updateGroupGeneralData(testGroup.id, userId, request)

        then: "group is found, permission passes, but the name conflicts"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * groupRepository.existsByGroupName("Taken Name") >> true
        0 * groupRepository.save(_ as Group)

        and: "exception is thrown"
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_NAME_TAKEN'
    }

    def "updateGroup should update rules and schedule when provided"() {
        given: "a request with rules and schedule"
        def request = UpdateGroupRequest.builder()
                .rules("Be respectful")
                .schedule("Weekends only")
                .build()

        and: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "updating group"
        groupService.updateGroup(testGroup.id, userId, request)

        then: "group is found, permission is checked, and rules/schedule are saved"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        // canManageMembers (B20's hasManagerRole) does a single findById(roleId) lookup, not findByRoleName
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRepository.save({ Group g -> g.rules == "Be respectful" && g.schedule == "Weekends only" }) >> testGroup
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
    }

    def "cancelJoinRequest should delete request when caller is the requestor and request is pending"() {
        given: "a pending join request owned by the caller"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L)
                .groupId(testGroup.id)
                .userId(userId)
                .status("pending")
                .build()

        when: "cancelling the join request"
        groupService.cancelJoinRequest(1L, userId)

        then: "request is found, group is active, request is deleted"
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        1 * joinRequestRepository.deleteById(1L)
    }

    def "cancelJoinRequest should throw NotFoundException when request does not exist"() {
        when: "cancelling a non-existent request"
        groupService.cancelJoinRequest(999L, userId)

        then: "request is not found"
        1 * joinRequestRepository.findById(999L) >> Optional.empty()

        and: "exception is thrown"
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_JOIN_REQUEST_NOT_FOUND'
    }

    def "cancelJoinRequest should throw BadRequestException when caller is not the requestor"() {
        given: "a pending join request owned by another user"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L)
                .groupId(testGroup.id)
                .userId(otherUserId)
                .status("pending")
                .build()

        when: "a different user tries to cancel"
        groupService.cancelJoinRequest(1L, userId)

        then: "request is found"
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        0 * joinRequestRepository.deleteById(_)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_REQUESTER_ONLY'
    }

    def "cancelJoinRequest should throw BadRequestException when group is inactive"() {
        given: "a pending request for an inactive group"
        def inactiveGroup = Group.builder().countryId(1L).regionId(1L)
                .id(testGroup.id)
                .groupName("Disbanded Group")
                .isActive(false)
                .build()

        def joinRequest = GroupJoinRequest.builder()
                .id(1L)
                .groupId(testGroup.id)
                .userId(userId)
                .status("pending")
                .build()

        when: "cancelling the request"
        groupService.cancelJoinRequest(1L, userId)

        then: "request is found, group is inactive"
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        1 * groupRepository.findById(testGroup.id) >> Optional.of(inactiveGroup)
        0 * joinRequestRepository.deleteById(_)

        and: "exception is thrown"
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "cancelJoinRequest should throw BadRequestException when request is not pending"() {
        given: "an already-accepted join request"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L)
                .groupId(testGroup.id)
                .userId(userId)
                .status("accepted")
                .build()

        when: "trying to cancel an accepted request"
        groupService.cancelJoinRequest(1L, userId)

        then: "request and group are found, status check fails"
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        0 * joinRequestRepository.deleteById(_)

        and: "exception is thrown"
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_JOIN_REQUEST_NOT_PENDING'
    }

    def "getPublicGroups should return all public groups when no filters provided (anonymous)"() {
        given: "public groups exist"
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([[testGroup, 3L] as Object[]])

        when: "getting public groups without any filter, unauthenticated"
        def result = groupService.getPublicGroups(null, null, null, null, pageable)

        then: "anonymous query is used"
        1 * groupRepository.searchPublicGroupsAnon(null, null, pageable) >> rawPage
        0 * groupRepository.searchPublicGroupsWithCounts(_, _, _, _)
        1 * userService.getUserSummariesByIds({ it.contains(userId) }) >> [(userId): testUser]

        and: "results are returned with isMember false"
        result != null
        result.totalElements == 1
        !result.content[0].isMember
        result.content[0].memberCount == 3
    }

    def "getPublicGroups should filter by sportId when provided (anonymous)"() {
        given: "public groups for a specific sport"
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([[testGroup, 2L] as Object[]])

        when: "getting public groups with sport filter, unauthenticated"
        def result = groupService.getPublicGroups(null, 1L, null, null, pageable)

        then: "anonymous query is called with sportId"
        1 * groupRepository.searchPublicGroupsAnon([1L], null, pageable) >> rawPage
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "results are returned with correct sportId"
        result != null
        result.totalElements == 1
        result.content[0].sportId == 1L
        result.content[0].memberCount == 2
    }

    // B5 — Group search & discovery

    def "getPublicGroups should filter by keyword on group name"() {
        given: "a group matching keyword"
        def pageable = PageRequest.of(0, 10)
        def matchingGroup = Group.builder().countryId(1L).regionId(1L)
                .id(2L).sportId(1L).groupName("Football Warriors")
                .isActive(true).isPrivate(false).createdBy(otherUserId).build()
        def rawPage = new PageImpl<Object[]>([[matchingGroup, 5L] as Object[]])

        when: "anonymous search with keyword 'warrior'"
        def result = groupService.getPublicGroups(null, null, null, "warrior", pageable)

        then: "anonymous query is called with keyword"
        1 * groupRepository.searchPublicGroupsAnon(null, "warrior", pageable) >> rawPage
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "matching group is returned"
        result.totalElements == 1
        result.content[0].groupName == "Football Warriors"
        result.content[0].memberCount == 5
    }

    def "getPublicGroups should filter by both keyword and sportId"() {
        given: "a group matching both filters"
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([[testGroup, 3L] as Object[]])

        when: "anonymous search with keyword and sportId"
        def result = groupService.getPublicGroups(null, 1L, null, "test", pageable)

        then: "anonymous query is called with both filters"
        1 * groupRepository.searchPublicGroupsAnon([1L], "test", pageable) >> rawPage
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "result is returned"
        result.totalElements == 1
        result.content[0].sportId == 1L
    }

    def "getPublicGroups should mark isMember true for groups the user belongs to"() {
        given: "an authenticated user who is a member of testGroup (SUM returns 1)"
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([[testGroup, 4L, 1L] as Object[]])

        when: "authenticated user searches"
        def result = groupService.getPublicGroups(userId, null, null, null, pageable)

        then: "authenticated query is called with userId"
        1 * groupRepository.searchPublicGroupsWithCounts(userId, null, null, pageable) >> rawPage
        0 * groupRepository.searchPublicGroupsAnon(_, _, _)
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "isMember is true"
        result.content[0].isMember == true
        result.content[0].memberCount == 4
    }

    def "getPublicGroups should put member groups before non-member groups"() {
        given: "two groups — user is member of Alpha (SUM=1), not Beta (SUM=0)"
        def pageable = PageRequest.of(0, 10)
        def alphaGroup = Group.builder().countryId(1L).regionId(1L)
                .id(10L).sportId(1L).groupName("Alpha Group")
                .isActive(true).isPrivate(false).createdBy(otherUserId).build()
        def betaGroup = Group.builder().countryId(1L).regionId(1L)
                .id(11L).sportId(1L).groupName("Beta Group")
                .isActive(true).isPrivate(false).createdBy(otherUserId).build()
        // DB returns Beta first, Alpha second — sort should flip them
        def rawPage = new PageImpl<Object[]>([
                [betaGroup, 5L, 0L] as Object[],
                [alphaGroup, 3L, 1L] as Object[]
        ])

        when: "authenticated user searches"
        def result = groupService.getPublicGroups(userId, null, null, null, pageable)

        then:
        1 * groupRepository.searchPublicGroupsWithCounts(userId, null, null, pageable) >> rawPage
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "Alpha (member) appears before Beta (non-member)"
        result.content[0].groupName == "Alpha Group"
        result.content[0].isMember == true
        result.content[1].groupName == "Beta Group"
        result.content[1].isMember == false
    }

    def "getPublicGroups should return empty page immediately without further queries"() {
        given: "no groups match the search"
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([])

        when: "searching with a keyword that matches nothing"
        def result = groupService.getPublicGroups(null, null, null, "xyznonexistent", pageable)

        then:
        1 * groupRepository.searchPublicGroupsAnon(null, "xyznonexistent", pageable) >> rawPage
        0 * userService.getUserSummariesByIds(_)

        and: "empty page is returned"
        result.totalElements == 0
        result.content.isEmpty()
    }

    // A10 — multi-value sportIds filter

    def "getPublicGroups should filter by multiple sportIds when provided (anonymous)"() {
        given: "public groups across multiple sports"
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([[testGroup, 2L] as Object[]])

        when: "getting public groups with a multi-sport filter, unauthenticated"
        def result = groupService.getPublicGroups(null, null, [1L, 2L], null, pageable)

        then: "anonymous query is called with the sportIds list"
        1 * groupRepository.searchPublicGroupsAnon([1L, 2L], null, pageable) >> rawPage
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "results are returned"
        result.totalElements == 1
    }

    def "getPublicGroups should treat an empty sportIds list as no sport filter when sportId is also absent"() {
        given: "public groups exist"
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([[testGroup, 3L] as Object[]])

        when: "searching with an explicitly empty sportIds list and no legacy sportId"
        def result = groupService.getPublicGroups(null, null, [], null, pageable)

        then: "the anonymous query receives no sport filter, same as omitting both params"
        1 * groupRepository.searchPublicGroupsAnon(null, null, pageable) >> rawPage
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "results are returned"
        result.totalElements == 1
    }

    def "getPublicGroups should fall back to the legacy sportId when sportIds is empty"() {
        given: "public groups for a specific sport"
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([[testGroup, 2L] as Object[]])

        when: "searching with an empty sportIds list but a legacy sportId present"
        def result = groupService.getPublicGroups(null, 1L, [], null, pageable)

        then: "the legacy sportId is used, wrapped as a single-element list"
        1 * groupRepository.searchPublicGroupsAnon([1L], null, pageable) >> rawPage
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "results are returned"
        result.totalElements == 1
    }

    def "getPublicGroups should prioritize sportIds over the legacy sportId when both are provided"() {
        given: "public groups across multiple sports"
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([[testGroup, 2L] as Object[]])

        when: "both sportId and sportIds are provided"
        def result = groupService.getPublicGroups(null, 99L, [1L, 2L], null, pageable)

        then: "sportIds wins — the legacy sportId is ignored, not combined/ORed"
        1 * groupRepository.searchPublicGroupsAnon([1L, 2L], null, pageable) >> rawPage
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]

        and: "results are returned"
        result.totalElements == 1
    }

    def "updateGroupSettings should update settings when user is owner"() {
        given: "an update request"
        def request = UpdateGroupSettingsRequest.builder()
                .allowMemberPosts(false)
                .requirePostApproval(true)
                .build()

        and: "existing settings"
        def settings = GroupSettings.builder()
                .id(1L)
                .groupId(testGroup.id)
                .allowMemberPosts(true)
                .requirePostApproval(false)
                .groupTypeId(defaultGroupType.id)
                .build()

        and: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()

        when: "updating group settings"
        def response = groupService.updateGroupSettings(testGroup.id, userId, request)

        then: "settings are updated"
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupSettingsRepository.save({ GroupSettings s ->
            !s.allowMemberPosts && s.requirePostApproval
        }) >> settings
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)

        and: "response is returned"
        response != null
        response.maxMembers == defaultGroupType.maxMembers
        response.groupTypeName == "DEFAULT"
    }

    def "updateGroupSettings should throw BadRequestException when user is admin"() {
        given: "an update request"
        def request = UpdateGroupSettingsRequest.builder()
                .allowMemberPosts(false)
                .build()

        and: "user is admin, not owner"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(adminRole.id)
                .build()

        when: "trying to update group settings"
        groupService.updateGroupSettings(testGroup.id, userId, request)

        then: "user is not authorized"
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        0 * groupSettingsRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_OWNER_REQUIRED'
    }

    def "updateGroupSettings should throw BadRequestException when user is member"() {
        given: "an update request"
        def request = UpdateGroupSettingsRequest.builder()
                .allowMemberPosts(false)
                .build()

        and: "user is a regular member"
        def regularMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(memberRole.id)
                .build()

        when: "trying to update group settings"
        groupService.updateGroupSettings(testGroup.id, userId, request)

        then: "user is not authorized"
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(regularMember)
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        0 * groupSettingsRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_OWNER_REQUIRED'
    }

    // B6a — Pinned posts

    def "pinPost should pin post successfully when caller is admin"() {
        given: "an admin and a valid GROUP_POST"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def postResponse = PostResponse.builder()
                .id(42L).groupId(testGroup.id).postType(PostType.GROUP_POST).content("Hello").build()
        def savedPin = GroupPinnedPost.builder()
                .id(1L).groupId(testGroup.id).postId(42L).pinnedBy(userId)
                .pinnedAt(Instant.now()).build()

        when: "pinning the post"
        def result = groupService.pinPost(testGroup.id, userId, 42L)

        then: "all guards pass and pin is saved"
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        1 * pinnedPostRepository.countByGroupId(testGroup.id) >> 0L
        1 * pinnedPostRepository.existsByGroupIdAndPostId(testGroup.id, 42L) >> false
        1 * postService.getPostById(42L, userId) >> postResponse
        1 * pinnedPostRepository.save(_ as GroupPinnedPost) >> savedPin

        and: "response has correct fields"
        result.postId == 42L
        result.pinnedBy == userId
        result.post.id == 42L
    }

    def "pinPost should throw BadRequestException when pin limit is reached"() {
        given: "caller is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when: "trying to pin an 11th post"
        groupService.pinPost(testGroup.id, userId, 99L)

        then: "pin count is already 10"
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * pinnedPostRepository.countByGroupId(testGroup.id) >> 10L
        0 * pinnedPostRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_PIN_LIMIT_REACHED'
    }

    def "pinPost should throw BadRequestException when post is already pinned"() {
        given: "caller is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when: "pinning a post that is already pinned"
        groupService.pinPost(testGroup.id, userId, 42L)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * pinnedPostRepository.countByGroupId(testGroup.id) >> 1L
        1 * pinnedPostRepository.existsByGroupIdAndPostId(testGroup.id, 42L) >> true
        0 * pinnedPostRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_POST_ALREADY_PINNED'
    }

    def "pinPost should throw BadRequestException when post belongs to a different group"() {
        given: "caller is owner, post belongs to group 99"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()
        def foreignPost = PostResponse.builder()
                .id(42L).groupId(99L).postType(PostType.GROUP_POST).build()

        when: "pinning a post from another group"
        groupService.pinPost(testGroup.id, userId, 42L)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * pinnedPostRepository.countByGroupId(testGroup.id) >> 0L
        1 * pinnedPostRepository.existsByGroupIdAndPostId(testGroup.id, 42L) >> false
        1 * postService.getPostById(42L, userId) >> foreignPost
        0 * pinnedPostRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_POST_NOT_PINNABLE'
    }

    def "pinPost should throw BadRequestException when post is not GROUP_POST type"() {
        given: "caller is owner, post is USER_FEED"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()
        def feedPost = PostResponse.builder()
                .id(42L).groupId(testGroup.id).postType(PostType.USER_FEED).build()

        when: "pinning a USER_FEED post"
        groupService.pinPost(testGroup.id, userId, 42L)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * pinnedPostRepository.countByGroupId(testGroup.id) >> 0L
        1 * pinnedPostRepository.existsByGroupIdAndPostId(testGroup.id, 42L) >> false
        1 * postService.getPostById(42L, userId) >> feedPost
        0 * pinnedPostRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_POST_NOT_PINNABLE'
    }

    def "pinPost should throw BadRequestException when caller is regular member"() {
        given: "caller is regular member"
        def regularMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()

        when: "member tries to pin"
        groupService.pinPost(testGroup.id, userId, 42L)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(regularMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        0 * pinnedPostRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "unpinPost should delete pin when caller is owner or admin"() {
        given: "caller is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when: "unpinning post 42"
        groupService.unpinPost(testGroup.id, userId, 42L)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * pinnedPostRepository.deleteByGroupIdAndPostId(testGroup.id, 42L)
    }

    def "unpinPost should throw BadRequestException when caller is regular member"() {
        given: "caller is regular member"
        def regularMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()

        when: "member tries to unpin"
        groupService.unpinPost(testGroup.id, userId, 42L)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(regularMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        0 * pinnedPostRepository.deleteByGroupIdAndPostId(_, _)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "getPinnedPosts should return all pinned posts ordered by pinnedAt desc for a member"() {
        given: "two pins and their post data"
        def pin1 = GroupPinnedPost.builder()
                .postId(10L).groupId(testGroup.id).pinnedBy(userId)
                .pinnedAt(Instant.now().minus(1, ChronoUnit.HOURS)).build()
        def pin2 = GroupPinnedPost.builder()
                .postId(20L).groupId(testGroup.id).pinnedBy(userId)
                .pinnedAt(Instant.now()).build()
        def post1 = PostResponse.builder().id(10L).content("First").build()
        def post2 = PostResponse.builder().id(20L).content("Second").build()

        and: "caller is a member"
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true

        when: "fetching pinned posts"
        def result = groupService.getPinnedPosts(testGroup.id, userId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * pinnedPostRepository.findByGroupIdOrderByPinnedAtDesc(testGroup.id) >> [pin2, pin1]
        1 * postService.getPostsByIds([20L, 10L], userId) >> [(20L): post2, (10L): post1]

        and: "both pinned posts are returned in order"
        result.size() == 2
        result[0].postId == 20L
        result[1].postId == 10L
    }

    def "getPinnedPosts should throw BadRequestException when caller is not a member"() {
        when: "a non-member tries to fetch pinned posts"
        groupService.getPinnedPosts(testGroup.id, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        0 * pinnedPostRepository.findByGroupIdOrderByPinnedAtDesc(_)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_MEMBER_REQUIRED'
    }

    // ─── Invitation tests ─────────────────────────────────────────────────────

    def "createInvitation should create invitation when all guards pass"() {
        given:
        def inviteeId = UUID.randomUUID()
        def request = CreateInvitationRequest.builder().inviteeId(inviteeId).build()
        def settings = GroupSettings.builder()
                .groupId(testGroup.id).allowMemberInvites(true).groupTypeId(defaultGroupType.id).build()
        def savedInvitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(inviteeId)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        def response = groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        2 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, inviteeId) >> false
        1 * userFriendService.areFriends(userId, inviteeId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, inviteeId, _) >> false
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(
                GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(memberRole.id).build())
        1 * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        1 * invitationRepository.save(_ as GroupInvitation) >> savedInvitation
        1 * invitationInviterRepository.save(_)
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt(_) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (inviteeId): testUser]
        response.status == "pending_owner"
        response.groupId == testGroup.id
        response.sportId == testGroup.sportId
    }

    def "createInvitation should throw BadRequestException when group is at its member cap"() {
        given:
        def inviteeId = UUID.randomUUID()
        def request = CreateInvitationRequest.builder().inviteeId(inviteeId).build()
        def settings = GroupSettings.builder()
                .groupId(testGroup.id).allowMemberInvites(true).groupTypeId(defaultGroupType.id).build()

        when:
        groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        2 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, inviteeId) >> false
        1 * userFriendService.areFriends(userId, inviteeId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, inviteeId, _) >> false
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> defaultGroupType.maxMembers
        0 * invitationRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_MEMBER_CAPACITY_REACHED'
    }

    def "createInvitation should throw when inviter is not a member"() {
        given:
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()

        when:
        groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> false
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_MEMBER_REQUIRED'
    }

    def "createInvitation should throw when allowMemberInvites is false"() {
        given:
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).allowMemberInvites(false).build()

        when:
        groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_MEMBER_INVITES_DISABLED'
    }

    def "createInvitation should throw when invitee is already a member"() {
        given:
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).allowMemberInvites(true).build()

        when:
        groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> true
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_ALREADY_MEMBER'
    }

    def "createInvitation should throw when inviter and invitee are not friends"() {
        given:
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).allowMemberInvites(true).build()

        when:
        groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> false
        0 * invitationRepository.save(_)

        and: "exception is thrown"
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_NOT_FRIENDS'
    }

    def "createInvitation should silently return existing invitation when duplicate pending exists"() {
        given:
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).allowMemberInvites(true).build()
        def existing = GroupInvitation.builder()
                .id(99L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        def response = groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> true
        1 * invitationRepository.findByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> Optional.of(existing)
        1 * invitationInviterRepository.existsByInvitationIdAndInviterId(99L, userId) >> true
        0 * invitationInviterRepository.save(_)
        0 * invitationRepository.save(_)
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt(_) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser]
        response.id == 99L
    }

    def "createInvitation should record a new co-inviter without changing status when a regular member joins a pending_owner invitation (B14)"() {
        given: "member A's invitation is already pending_owner; member B (not owner/admin) also invites the same person"
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).allowMemberInvites(true).build()
        def existing = GroupInvitation.builder()
                .id(99L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def memberBId = UUID.randomUUID()
        def otherTestUser = UserSummaryResponse.builder().id(memberBId).fullName("Other Member").build()

        when:
        def response = groupService.createInvitation(testGroup.id, memberBId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, memberBId) >> true
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(memberBId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> true
        1 * invitationRepository.findByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> Optional.of(existing)
        1 * invitationInviterRepository.existsByInvitationIdAndInviterId(99L, memberBId) >> false
        1 * invitationInviterRepository.save({ it.invitationId == 99L && it.inviterId == memberBId })

        and: "member B has no approval rights, so the status is untouched — still pending_owner"
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, memberBId) >> Optional.of(
                GroupMember.builder().groupId(testGroup.id).userId(memberBId).roleId(memberRole.id).build())
        1 * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        0 * invitationRepository.save(_)

        and: "the response lists both co-inviters, oldest first"
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt([99L]) >> [
                GroupInvitationInviter.builder().invitationId(99L).inviterId(userId).createdAt(Instant.now().minus(5, ChronoUnit.MINUTES)).build(),
                GroupInvitationInviter.builder().invitationId(99L).inviterId(memberBId).createdAt(Instant.now()).build(),
        ]
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser, (memberBId): otherTestUser]
        response.status == "pending_owner"
        response.inviterFullNames == [testUser.fullName, otherTestUser.fullName]
    }

    def "createInvitation should auto-approve to pending_user when a co-inviting owner/admin joins a pending_owner invitation (B14)"() {
        given: "member A's invitation is pending_owner; the group's admin also invites the same person"
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).allowMemberInvites(true).build()
        def existing = GroupInvitation.builder()
                .id(99L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(otherUserId)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when: "the caller (userId) is the group's admin"
        def response = groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> true
        1 * invitationRepository.findByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> Optional.of(existing)
        1 * invitationInviterRepository.existsByInvitationIdAndInviterId(99L, userId) >> false
        1 * invitationInviterRepository.save({ it.invitationId == 99L && it.inviterId == userId })

        and: "userId is an admin, so joining as a co-inviter auto-approves the still-pending_owner row (B11 rule 1's reasoning, applied to B14)"
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(
                GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(adminRole.id).build())
        1 * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        1 * joinRequestRepository.findByGroupIdAndUserIdAndStatus(testGroup.id, otherUserId, "pending") >> Optional.empty()
        1 * invitationRepository.save({ it.id == 99L && it.status == "pending_user" && it.reviewedBy == userId }) >> { GroupInvitation inv -> inv }

        and:
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt([99L]) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser]
        response.status == "pending_user"
    }

    def "createInvitation should auto-accept via an existing pending join request when a co-inviting owner/admin joins (B14 + B11 rule 2)"() {
        given: "member A's invitation is pending_owner, the invitee has independently also sent a join request, and the group's admin also invites them"
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).allowMemberInvites(true).build()
        def existing = GroupInvitation.builder()
                .id(99L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(otherUserId)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def pendingJoinRequest = GroupJoinRequest.builder()
                .id(7L).groupId(testGroup.id).userId(otherUserId).status("pending").build()
        def adminMember = GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def settingsForCapacity = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()

        when:
        def response = groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> true
        1 * invitationRepository.findByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> Optional.of(existing)
        1 * invitationInviterRepository.existsByInvitationIdAndInviterId(99L, userId) >> false
        1 * invitationInviterRepository.save({ it.invitationId == 99L && it.inviterId == userId })
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        1 * joinRequestRepository.findByGroupIdAndUserIdAndStatus(testGroup.id, otherUserId, "pending") >> Optional.of(pendingJoinRequest)
        1 * invitationRepository.save({ it.id == 99L && it.status == "accepted" && it.reviewedBy == userId }) >> { GroupInvitation inv -> inv }

        and: "finalizeMembership runs; the welcome post is authored by resolveGroupOwnerId (here, userId), independent of who's credited in its text"
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settingsForCapacity)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupRoleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        1 * groupMemberRepository.save({ it.userId == otherUserId && it.roleId == memberRole.id })
        1 * groupMemberRepository.findByGroupIdAndRoleId(testGroup.id, ownerRole.id) >> [adminMember]
        1 * postService.createSystemPost(testGroup.id, userId, _ as String, _ as SystemCode, _ as Map)
        1 * joinRequestRepository.save({ it.status == "accepted" && it.reviewedBy == userId })

        and:
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt([99L]) >> []
        _ * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser]
        response.status == "accepted"
    }

    def "createInvitation should create a fresh invitation when the invitee's only prior invitation was declined_by_owner (B14)"() {
        given: "yesterday's invitation was declined by the owner, so it no longer counts as pending — a new invite starts a brand-new row, not a merge"
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder()
                .groupId(testGroup.id).allowMemberInvites(true).groupTypeId(defaultGroupType.id).build()
        def savedInvitation = GroupInvitation.builder()
                .id(2L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        def response = groupService.createInvitation(testGroup.id, userId, request)

        then: "the repository's own pending-only status filter already excludes the declined_by_owner row, so this is a normal create"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        2 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> false
        0 * invitationRepository.findByGroupIdAndInviteeIdAndStatusIn(_, _, _)
        0 * invitationInviterRepository.existsByInvitationIdAndInviterId(_, _)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(
                GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(memberRole.id).build())
        1 * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        1 * invitationRepository.save(_ as GroupInvitation) >> savedInvitation
        1 * invitationInviterRepository.save({ it.invitationId == 2L && it.inviterId == userId })
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt(_) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser]
        response.status == "pending_owner"
    }

    def "createInvitation should create a fresh invitation when the invitee's only prior invitation was declined_by_user (B14)"() {
        given: "yesterday's invitation was rejected by the invitee themselves, so it no longer counts as pending — a new invite starts a brand-new row, not a merge"
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder()
                .groupId(testGroup.id).allowMemberInvites(true).groupTypeId(defaultGroupType.id).build()
        def savedInvitation = GroupInvitation.builder()
                .id(3L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        def response = groupService.createInvitation(testGroup.id, userId, request)

        then: "the repository's own pending-only status filter already excludes the declined_by_user row, so this is a normal create"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        2 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> false
        0 * invitationRepository.findByGroupIdAndInviteeIdAndStatusIn(_, _, _)
        0 * invitationInviterRepository.existsByInvitationIdAndInviterId(_, _)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(
                GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(memberRole.id).build())
        1 * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        1 * invitationRepository.save(_ as GroupInvitation) >> savedInvitation
        1 * invitationInviterRepository.save({ it.invitationId == 3L && it.inviterId == userId })
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt(_) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser]
        response.status == "pending_owner"
    }

    def "createInvitation should skip pending_owner when inviter is owner/admin (B11 rule 1)"() {
        given: "the group's owner inviting a friend, with no pending join request in the way"
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder()
                .groupId(testGroup.id).allowMemberInvites(true).groupTypeId(defaultGroupType.id).build()
        def savedInvitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_user").reviewedBy(userId).reviewedAt(Instant.now())
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()

        when:
        def response = groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        2 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> false
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(
                GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build())
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * joinRequestRepository.findByGroupIdAndUserIdAndStatus(testGroup.id, otherUserId, "pending") >> Optional.empty()
        1 * invitationRepository.save({ it.status == "pending_user" && it.reviewedBy == userId }) >> savedInvitation
        1 * invitationInviterRepository.save(_)
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt(_) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser]

        and: "no side-effect membership is created — this is still just an invitation awaiting the invitee"
        0 * groupMemberRepository.save(_)
        0 * joinRequestRepository.save(_)

        and:
        response.status == "pending_user"
    }

    def "createInvitation should auto-accept via an existing pending join request when owner/admin invites (B11 rules 1+2)"() {
        given: "the group's owner inviting someone who already asked to join"
        def request = CreateInvitationRequest.builder().inviteeId(otherUserId).build()
        def settings = GroupSettings.builder()
                .groupId(testGroup.id).allowMemberInvites(true).groupTypeId(defaultGroupType.id).build()
        def pendingJoinRequest = GroupJoinRequest.builder()
                .id(5L).groupId(testGroup.id).userId(otherUserId).status("pending").build()
        def savedInvitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("accepted").reviewedBy(userId).reviewedAt(Instant.now())
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def ownerMember = GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when:
        def response = groupService.createInvitation(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        2 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> false
        2 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        2 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * joinRequestRepository.findByGroupIdAndUserIdAndStatus(testGroup.id, otherUserId, "pending") >> Optional.of(pendingJoinRequest)
        1 * invitationRepository.save({ it.status == "accepted" && it.reviewedBy == userId }) >> savedInvitation
        1 * invitationInviterRepository.save(_)
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt(_) >> []

        and: "finalizeMembership runs: capacity, member insert, welcome post crediting the owner"
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.save({ it.userId == otherUserId && it.roleId == memberRole.id })
        1 * groupRoleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        1 * groupMemberRepository.findByGroupIdAndRoleId(testGroup.id, ownerRole.id) >> [ownerMember]
        1 * postService.createSystemPost(testGroup.id, userId, _ as String, _ as SystemCode, _ as Map)

        and: "the pre-existing join request is closed out as accepted, not left dangling"
        1 * joinRequestRepository.save({ it.status == "accepted" && it.reviewedBy == userId })

        and:
        1 * userService.getUserSummariesByIds([otherUserId, userId]) >> [(userId): testUser, (otherUserId): testUser]
        1 * userService.getUserSummariesByIds([userId, otherUserId]) >> [(userId): testUser, (otherUserId): testUser]
        response.status == "accepted"
    }

    def "approveInvitation should move status to pending_user"() {
        given:
        def inviteeId = UUID.randomUUID()
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(inviteeId)
                .status("pending_owner").build()

        when:
        groupService.approveInvitation(1L, userId)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(
                GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build())
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * joinRequestRepository.findByGroupIdAndUserIdAndStatus(testGroup.id, inviteeId, "pending") >> Optional.empty()
        1 * invitationRepository.save({ it.status == "pending_user" }) >> { GroupInvitation inv -> inv }
    }

    def "approveInvitation should throw when caller is not owner or admin"() {
        given:
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(UUID.randomUUID())
                .status("pending_owner").build()

        when:
        groupService.approveInvitation(1L, otherUserId)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.empty()
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "approveInvitation should throw when invitation is not in pending_owner status"() {
        given:
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(UUID.randomUUID())
                .status("pending_user").build()

        when:
        groupService.approveInvitation(1L, userId)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(
                GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build())
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_INVITATION_NOT_PENDING'
    }

    def "approveInvitation should auto-accept via an existing pending join request instead of moving to pending_user (B11 rule 2)"() {
        given: "a member-sent invitation, and the invitee has independently also sent a join request"
        def inviteeId = UUID.randomUUID()
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(inviteeId)
                .status("pending_owner").build()
        def pendingJoinRequest = GroupJoinRequest.builder()
                .id(9L).groupId(testGroup.id).userId(inviteeId).status("pending").build()
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()
        def ownerMember = GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when:
        groupService.approveInvitation(1L, userId)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * joinRequestRepository.findByGroupIdAndUserIdAndStatus(testGroup.id, inviteeId, "pending") >> Optional.of(pendingJoinRequest)
        1 * invitationRepository.save({ it.status == "accepted" && it.reviewedBy == userId }) >> { GroupInvitation inv -> inv }

        and: "finalizeMembership runs, crediting the invitation's original inviter (a regular member), not the approving owner"
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupRoleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        1 * groupMemberRepository.save({ it.userId == inviteeId && it.roleId == memberRole.id })
        1 * groupMemberRepository.findByGroupIdAndRoleId(testGroup.id, ownerRole.id) >> [ownerMember]
        1 * postService.createSystemPost(testGroup.id, userId, _ as String, _ as SystemCode, _ as Map)
        1 * userService.getUserSummariesByIds([inviteeId, otherUserId]) >> [(inviteeId): testUser, (otherUserId): testUser]

        and: "the pre-existing join request is closed out as accepted by the approving owner, not left dangling"
        1 * joinRequestRepository.save({ it.status == "accepted" && it.reviewedBy == userId })
    }

    def "acceptInvitation should add invitee as group_member"() {
        given:
        def inviteeId = UUID.randomUUID()
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(inviteeId)
                .status("pending_user").build()
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when:
        groupService.acceptInvitation(1L, inviteeId)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupRoleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        1 * groupMemberRepository.save({ it.userId == inviteeId && it.roleId == memberRole.id })
        1 * invitationRepository.save({ it.status == "accepted" })

        and: "welcome post mentions the inviter, authored by the owner"
        1 * userService.getUserSummariesByIds([inviteeId, otherUserId]) >> [(inviteeId): testUser, (otherUserId): testUser]
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndRoleId(testGroup.id, ownerRole.id) >> [ownerMember]
        1 * postService.createSystemPost(testGroup.id, userId, { it.contains("invited by") },
                SystemCode.GROUP_MEMBER_JOINED_INVITED,
                { it.keySet() == ["name", "inviter"] as Set && it.name == testUser.fullName && it.inviter == testUser.fullName })
    }

    def "acceptInvitation should throw BadRequestException when group is at its member cap"() {
        given:
        def inviteeId = UUID.randomUUID()
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(inviteeId)
                .status("pending_user").build()
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()

        when:
        groupService.acceptInvitation(1L, inviteeId)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> defaultGroupType.maxMembers
        0 * groupMemberRepository.save(_)
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_MEMBER_CAPACITY_REACHED'
    }

    def "acceptInvitation should throw when caller is not the invitee"() {
        given:
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(UUID.randomUUID())
                .status("pending_user").build()

        when:
        groupService.acceptInvitation(1L, userId)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_INVITEE_ONLY'
    }

    def "rejectInvitation should set status to declined_by_user and persist the given reason"() {
        given:
        def inviteeId = UUID.randomUUID()
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(inviteeId)
                .status("pending_user").build()

        when:
        groupService.rejectInvitation(1L, inviteeId, "Schedule doesn't work for me")

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * invitationRepository.save({
            it.status == "declined_by_user" && it.rejectReason == "Schedule doesn't work for me"
        })
    }

    def "rejectInvitation should allow a null reason (B13: optional at the API layer)"() {
        given:
        def inviteeId = UUID.randomUUID()
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(inviteeId)
                .status("pending_user").build()

        when:
        groupService.rejectInvitation(1L, inviteeId, null)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * invitationRepository.save({ it.status == "declined_by_user" && it.rejectReason == null })
    }

    def "rejectInvitation should throw when invitation is not in pending_user status"() {
        given:
        def inviteeId = UUID.randomUUID()
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(inviteeId)
                .status("pending_owner").build()

        when:
        groupService.rejectInvitation(1L, inviteeId, null)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_INVITATION_NOT_PENDING'
    }

    def "declineInvitation should set status to declined_by_owner"() {
        given:
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(UUID.randomUUID())
                .status("pending_owner").build()

        when:
        groupService.declineInvitation(1L, userId)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(
                GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build())
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * invitationRepository.save({ it.status == "declined_by_owner" })
    }

    def "getGroupInvitations should throw when caller is not owner or admin"() {
        given:
        def pageable = PageRequest.of(0, 10)

        when:
        groupService.getGroupInvitations(testGroup.id, otherUserId, pageable)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.empty()
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "getGroupInvitations should return pending_owner rows with the group's sportId (B15) for an owner caller"() {
        given: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()
        def pageable = PageRequest.of(0, 10)
        def inviteeId = UUID.randomUUID()
        def pendingInvitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(inviteeId)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def page = new PageImpl<GroupInvitation>([pendingInvitation], pageable, 1)

        when:
        def response = groupService.getGroupInvitations(testGroup.id, userId, pageable)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        1 * invitationRepository.findByGroupIdAndStatus(testGroup.id, "pending_owner", pageable) >> page
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt([1L]) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (inviteeId): testUser]
        response.content.size() == 1
        response.content[0].sportId == testGroup.sportId
    }

    def "getDeclinedInvitations should throw NotFoundException when group does not exist"() {
        given:
        def pageable = PageRequest.of(0, 10)

        when:
        groupService.getDeclinedInvitations(999L, userId, pageable)

        then:
        1 * groupRepository.existsById(999L) >> false
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "getDeclinedInvitations should throw when caller is not owner or admin"() {
        given:
        def pageable = PageRequest.of(0, 10)

        when:
        groupService.getDeclinedInvitations(testGroup.id, otherUserId, pageable)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.empty()
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "getDeclinedInvitations should return declined_by_user rows with their rejectReason for an owner caller"() {
        given: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id)
                .userId(userId)
                .roleId(ownerRole.id)
                .build()
        def pageable = PageRequest.of(0, 10)
        def inviteeId = UUID.randomUUID()
        def declinedInvitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(inviteeId)
                .status("declined_by_user").rejectReason("Schedule doesn't work for me")
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def page = new PageImpl<GroupInvitation>([declinedInvitation], pageable, 1)

        when:
        def response = groupService.getDeclinedInvitations(testGroup.id, userId, pageable)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        // canManageMembers (B20's hasManagerRole) does a single findById(roleId) lookup, not findByRoleName
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        1 * invitationRepository.findByGroupIdAndStatus(testGroup.id, "declined_by_user", pageable) >> page
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt([1L]) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (inviteeId): testUser]
        response.content.size() == 1
        response.content[0].rejectReason == "Schedule doesn't work for me"
        response.content[0].sportId == testGroup.sportId
    }

    def "getMemberSentInvitations should throw when caller is not a member"() {
        given:
        def pageable = PageRequest.of(0, 10)

        when:
        groupService.getMemberSentInvitations(testGroup.id, otherUserId, pageable)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_MEMBER_REQUIRED'
    }

    def "getMemberSentInvitations should return both pending_owner and pending_user rows in one page"() {
        given:
        def pageable = PageRequest.of(0, 10)
        def inviteeId1 = UUID.randomUUID()
        def inviteeId2 = UUID.randomUUID()
        def pendingOwnerInvitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(inviteeId1)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def pendingUserInvitation = GroupInvitation.builder()
                .id(2L).groupId(testGroup.id).inviterId(userId).inviteeId(inviteeId2)
                .status("pending_user").createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def page = new PageImpl<GroupInvitation>([pendingOwnerInvitation, pendingUserInvitation], pageable, 2)

        when:
        def response = groupService.getMemberSentInvitations(testGroup.id, userId, pageable)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        1 * invitationRepository.findByGroupIdAndCoInviterIdAndStatusIn(
                testGroup.id, userId, ["pending_owner", "pending_user"], pageable) >> page
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt([1L, 2L]) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (inviteeId1): testUser, (inviteeId2): testUser]
        response.content.size() == 2
        response.content*.status as Set == ["pending_owner", "pending_user"] as Set
        response.content.every { it.sportId == testGroup.sportId }
    }

    def "getMemberSentInvitations should include an invitation where the caller is a co-inviter, not the original inviter (B14)"() {
        given: "otherUserId originally created the invitation; userId later joined it as a co-inviter"
        def pageable = PageRequest.of(0, 10)
        def inviteeId = UUID.randomUUID()
        def invitation = GroupInvitation.builder()
                .id(5L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(inviteeId)
                .status("pending_owner").createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def page = new PageImpl<GroupInvitation>([invitation], pageable, 1)

        when: "userId (the co-inviter, not the original inviter) checks their own sent invitations"
        def response = groupService.getMemberSentInvitations(testGroup.id, userId, pageable)

        then: "the query itself is scoped to co-inviters, not GroupInvitation.inviterId — this row is found via userId's group_invitation_inviters entry"
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        1 * invitationRepository.findByGroupIdAndCoInviterIdAndStatusIn(
                testGroup.id, userId, ["pending_owner", "pending_user"], pageable) >> page
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt([5L]) >> [
                GroupInvitationInviter.builder().invitationId(5L).inviterId(otherUserId).createdAt(Instant.now().minus(3, ChronoUnit.MINUTES)).build(),
                GroupInvitationInviter.builder().invitationId(5L).inviterId(userId).createdAt(Instant.now()).build(),
        ]
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser, (inviteeId): testUser]
        response.content.size() == 1
        response.content[0].inviterFullNames.size() == 2
    }

    def "getUserPendingInvitations should resolve each row's own group's sportId (B15) across multiple groups in one page"() {
        given: "two pending_user invitations to the same invitee from two different groups/sports"
        def otherGroup = Group.builder().countryId(1L).regionId(1L)
                .id(42L).sportId(7L).groupName("Basketball Crew")
                .isPrivate(false).isActive(true).createdBy(userId)
                .createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def pageable = PageRequest.of(0, 10)
        def invitationInTestGroup = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_user").createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def invitationInOtherGroup = GroupInvitation.builder()
                .id(2L).groupId(otherGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_user").createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def page = new PageImpl<GroupInvitation>([invitationInTestGroup, invitationInOtherGroup], pageable, 2)

        when:
        def response = groupService.getUserPendingInvitations(otherUserId, pageable)

        then:
        1 * invitationRepository.findByInviteeIdAndStatus(otherUserId, "pending_user", pageable) >> page
        1 * groupRepository.findAllById([testGroup.id, otherGroup.id]) >> [testGroup, otherGroup]
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt([1L, 2L]) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser]
        response.content.size() == 2
        response.content.find { it.groupId == testGroup.id }.sportId == testGroup.sportId
        response.content.find { it.groupId == otherGroup.id }.sportId == otherGroup.sportId
    }

    def "getUserPendingInvitations should default sportId to null when the invitation's group is missing from the batch"() {
        given: "a pending_user invitation whose group lookup misses (defensive fallback, shouldn't happen in practice)"
        def pageable = PageRequest.of(0, 10)
        def orphanInvitation = GroupInvitation.builder()
                .id(9L).groupId(999L).inviterId(userId).inviteeId(otherUserId)
                .status("pending_user").createdAt(Instant.now()).updatedAt(Instant.now()).build()
        def page = new PageImpl<GroupInvitation>([orphanInvitation], pageable, 1)

        when:
        def response = groupService.getUserPendingInvitations(otherUserId, pageable)

        then:
        1 * invitationRepository.findByInviteeIdAndStatus(otherUserId, "pending_user", pageable) >> page
        1 * groupRepository.findAllById([999L]) >> []
        1 * invitationInviterRepository.findByInvitationIdInOrderByCreatedAt([9L]) >> []
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser, (otherUserId): testUser]
        response.content.size() == 1
        response.content[0].groupName == "Unknown Group"
        response.content[0].sportId == null
    }

    def "cancelInvitation should delete invitation when caller is the inviter and status is pending_owner"() {
        given: "a pending_owner invitation sent by the caller, with no other co-inviters"
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_owner").build()

        when: "cancelling the invitation"
        groupService.cancelInvitation(1L, userId)

        then: "invitation is found, caller is a co-inviter, group is active"
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * invitationInviterRepository.existsByInvitationIdAndInviterId(1L, userId) >> true
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)

        and: "B14: the caller's own co-inviter row is removed, and since they were the last one, the invitation itself is deleted too"
        1 * invitationInviterRepository.deleteByInvitationIdAndInviterId(1L, userId)
        1 * invitationInviterRepository.countByInvitationId(1L) >> 0L
        1 * invitationRepository.deleteById(1L)
    }

    def "cancelInvitation should withdraw the caller's own co-invite without deleting the invitation when other co-inviters remain"() {
        given: "a pending_owner invitation with two co-inviters"
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_owner").build()

        when: "one of the two co-inviters withdraws"
        groupService.cancelInvitation(1L, userId)

        then:
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * invitationInviterRepository.existsByInvitationIdAndInviterId(1L, userId) >> true
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        1 * invitationInviterRepository.deleteByInvitationIdAndInviterId(1L, userId)
        1 * invitationInviterRepository.countByInvitationId(1L) >> 1L
        0 * invitationRepository.deleteById(_)
    }

    def "cancelInvitation should throw NotFoundException when invitation does not exist"() {
        when: "cancelling a non-existent invitation"
        groupService.cancelInvitation(999L, userId)

        then: "invitation is not found"
        1 * invitationRepository.findById(999L) >> Optional.empty()

        and: "exception is thrown"
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_INVITATION_NOT_FOUND'
    }

    def "cancelInvitation should throw BadRequestException when caller is not a recorded co-inviter"() {
        given: "a pending_owner invitation sent by another user, with the caller never having co-invited"
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(otherUserId).inviteeId(userId)
                .status("pending_owner").build()

        when: "a different user tries to cancel"
        groupService.cancelInvitation(1L, userId)

        then: "invitation is found"
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * invitationInviterRepository.existsByInvitationIdAndInviterId(1L, userId) >> false
        0 * invitationInviterRepository.deleteByInvitationIdAndInviterId(_, _)
        0 * invitationRepository.deleteById(_)

        and: "exception is thrown"
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_INVITER_ONLY'
    }

    def "cancelInvitation should throw BadRequestException when group is inactive"() {
        given: "a pending_owner invitation for an inactive group"
        def inactiveGroup = Group.builder().countryId(1L).regionId(1L)
                .id(testGroup.id)
                .groupName("Disbanded Group")
                .isActive(false)
                .build()

        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_owner").build()

        when: "cancelling the invitation"
        groupService.cancelInvitation(1L, userId)

        then: "invitation is found, caller is a co-inviter, group is inactive"
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * invitationInviterRepository.existsByInvitationIdAndInviterId(1L, userId) >> true
        1 * groupRepository.findById(testGroup.id) >> Optional.of(inactiveGroup)
        0 * invitationRepository.deleteById(_)

        and: "exception is thrown"
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "cancelInvitation should throw BadRequestException when invitation is not pending_owner"() {
        given: "an already-approved invitation"
        def invitation = GroupInvitation.builder()
                .id(1L).groupId(testGroup.id).inviterId(userId).inviteeId(otherUserId)
                .status("pending_user").build()

        when: "trying to cancel a pending_user invitation"
        groupService.cancelInvitation(1L, userId)

        then: "invitation and group are found, caller is a co-inviter, status check fails"
        1 * invitationRepository.findById(1L) >> Optional.of(invitation)
        1 * invitationInviterRepository.existsByInvitationIdAndInviterId(1L, userId) >> true
        1 * groupRepository.findById(testGroup.id) >> Optional.of(testGroup)
        0 * invitationRepository.deleteById(_)

        and: "exception is thrown"
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_INVITATION_NOT_PENDING'
    }

    // ─── removeMember ─────────────────────────────────────────────────────────

    def "removeMember should delete membership when caller is admin"() {
        given: "admin removes a regular member"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def targetMember = GroupMember.builder()
                .groupId(testGroup.id).userId(otherUserId).roleId(memberRole.id).build()

        when:
        groupService.removeMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.of(targetMember)
        1 * groupMemberRepository.deleteByGroupIdAndUserId(testGroup.id, otherUserId)
    }

    def "removeMember should throw NotFoundException when group does not exist"() {
        when:
        groupService.removeMember(999L, userId, otherUserId)

        then:
        1 * groupRepository.existsById(999L) >> false
        0 * groupMemberRepository.deleteByGroupIdAndUserId(_, _)
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "removeMember should throw BadRequestException when caller is not admin or owner"() {
        given: "caller is regular member"
        def callerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()

        when:
        groupService.removeMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(callerMember)
        0 * groupMemberRepository.deleteByGroupIdAndUserId(_, _)
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "removeMember should throw BadRequestException when target is group owner"() {
        given: "admin tries to remove the group owner"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(otherUserId).roleId(ownerRole.id).build()

        when:
        groupService.removeMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.of(ownerMember)
        0 * groupMemberRepository.deleteByGroupIdAndUserId(_, _)
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_OWNER_CANNOT_BE_REMOVED'
    }

    // ─── B29: the group fund's leave and remove guard ─────────────────────────

    def "B29 leaveMember runs the fund guard as a leave, before the membership is deleted"() {
        given:
        def callerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()
        groupRepository.existsById(testGroup.id) >> true
        groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(callerMember)

        when:
        groupService.leaveMember(testGroup.id, userId)

        then:
        1 * groupFundService.requireMemberMayLeave(testGroup.id, userId, false)

        then:
        1 * groupMemberRepository.deleteByGroupIdAndUserId(testGroup.id, userId)
    }

    def "B29 leaveMember keeps the member and publishes nothing when the fund guard refuses"() {
        given:
        def callerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()
        groupRepository.existsById(testGroup.id) >> true
        groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(callerMember)
        groupFundService.requireMemberMayLeave(testGroup.id, userId, false) >>
                { throw new ConflictException("GROUP_FUND_TREASURER_CANNOT_LEAVE", "Treasurer", null) }

        when:
        groupService.leaveMember(testGroup.id, userId)

        then:
        def e = thrown(ConflictException)
        e.errorCode == "GROUP_FUND_TREASURER_CANNOT_LEAVE"
        0 * groupMemberRepository.deleteByGroupIdAndUserId(_, _)
        0 * stringRedisTemplate.opsForStream()
    }

    def "B29 removeMember runs the fund guard as a removal, before the membership is deleted"() {
        given:
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def targetMember = GroupMember.builder()
                .groupId(testGroup.id).userId(otherUserId).roleId(memberRole.id).build()
        groupRepository.existsById(testGroup.id) >> true
        groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.of(targetMember)

        when:
        groupService.removeMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupFundService.requireMemberMayLeave(testGroup.id, otherUserId, { it == Boolean.TRUE })

        then:
        1 * groupMemberRepository.deleteByGroupIdAndUserId(testGroup.id, otherUserId)
    }

    def "B29 removeMember keeps the member when the fund guard refuses"() {
        given:
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def targetMember = GroupMember.builder()
                .groupId(testGroup.id).userId(otherUserId).roleId(memberRole.id).build()
        groupRepository.existsById(testGroup.id) >> true
        groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.of(targetMember)
        groupFundService.requireMemberMayLeave(testGroup.id, otherUserId, true) >>
                { throw new ConflictException("GROUP_FUND_MEMBER_HAS_OPEN_TASKS", "open", null) }

        when:
        groupService.removeMember(testGroup.id, userId, otherUserId)

        then:
        def e = thrown(ConflictException)
        e.errorCode == "GROUP_FUND_MEMBER_HAS_OPEN_TASKS"
        0 * groupMemberRepository.deleteByGroupIdAndUserId(_, _)
    }

    // ─── leaveMember ──────────────────────────────────────────────────────────

    def "leaveMember should delete membership when caller is regular member"() {
        given: "regular member wants to leave"
        def callerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()

        when:
        groupService.leaveMember(testGroup.id, userId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(callerMember)
        1 * groupMemberRepository.deleteByGroupIdAndUserId(testGroup.id, userId)
    }

    def "leaveMember should throw NotFoundException when group does not exist"() {
        when:
        groupService.leaveMember(999L, userId)

        then:
        1 * groupRepository.existsById(999L) >> false
        0 * groupMemberRepository.deleteByGroupIdAndUserId(_, _)
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "leaveMember should throw BadRequestException when caller is the group owner"() {
        given: "owner tries to leave without transferring first"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()

        when:
        groupService.leaveMember(testGroup.id, userId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        0 * groupMemberRepository.deleteByGroupIdAndUserId(_, _)
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_OWNER_CANNOT_LEAVE'
    }

    // ─── domain event publishing (chat sync) ─────────────────────────────────
    // Regression coverage for services/chat's sync mechanism (services/chat/docs/SYNC_DESIGN.md)
    // — added 2026-07-27 after an audit found the Redis-publish call sites had zero assertions of
    // their own beyond "the constructor still compiles." publishDomainEvent's own try/catch means
    // a mis-stubbed stringRedisTemplate silently swallows the resulting exception rather than
    // failing the test loudly — these tests exist specifically to catch a wrong event_type or a
    // wrong/missing payload field, which nothing else would.

    def "createGroup publishes a group.member_added event for the owner"() {
        given: "a create group request with a sport the user has a profile for"
        def request = CreateGroupRequest.builder()
                .sportId(1L).groupName("New Group").description("New Description").isPrivate(false).countryId(1L).regionId(1L)
                .build()
        def streamOps = Mock(StreamOperations)

        when: "creating a group"
        groupService.createGroup(userId, request)

        then: "the usual createGroup collaborators"
        1 * groupRepository.existsByGroupName(request.groupName) >> false
        1 * sportService.requireActiveSportById(1L) >> activeSport
        1 * userSportProfileService.hasActiveProfileForActiveSport(userId, 1L) >> true
        1 * groupRepository.save(_ as Group) >> testGroup
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.save(_ as GroupMember) >> new GroupMember()
        1 * groupTypeRepository.findByTypeName("DEFAULT") >> Optional.of(defaultGroupType)
        1 * groupSettingsRepository.save(_ as GroupSettings) >> new GroupSettings()
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >>
                Optional.of(GroupMember.builder().roleId(ownerRole.id).build())
        1 * groupRoleRepository.findById(ownerRole.id) >> Optional.of(ownerRole)

        and: "a group.member_added event is published for the owner"
        1 * stringRedisTemplate.opsForStream() >> streamOps
        1 * streamOps.add({ MapRecord record ->
            def payload = objectMapper.readValue(record.value['payload'] as String, Map)
            record.value['event_type'] == 'group.member_added' &&
                    payload['group_id'] == testGroup.id &&
                    payload['user_id'] == userId.toString() &&
                    payload['role'] == 'group_owner'
        })
    }

    def "finalizeMembership (via acceptJoinRequest) publishes a group.member_added event for the new member"() {
        given: "a pending join request"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L).groupId(testGroup.id).userId(otherUserId).status("pending").build()
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()
        def streamOps = Mock(StreamOperations)

        when: "accepting join request"
        groupService.acceptJoinRequest(1L, userId)

        then: "the usual acceptJoinRequest collaborators"
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * groupRoleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        1 * groupMemberRepository.save(_ as GroupMember)
        1 * joinRequestRepository.save({ GroupJoinRequest req -> req.status == "accepted" })
        1 * userService.getUserSummariesByIds([otherUserId]) >> [(otherUserId): testUser]
        1 * groupMemberRepository.findByGroupIdAndRoleId(testGroup.id, ownerRole.id) >> [ownerMember]
        1 * postService.createSystemPost(testGroup.id, userId, _ as String, _ as SystemCode, _ as Map)

        and: "a group.member_added event is published for the new member, not the admin who approved it"
        1 * stringRedisTemplate.opsForStream() >> streamOps
        1 * streamOps.add({ MapRecord record ->
            def payload = objectMapper.readValue(record.value['payload'] as String, Map)
            record.value['event_type'] == 'group.member_added' &&
                    payload['group_id'] == testGroup.id &&
                    payload['user_id'] == otherUserId.toString() &&
                    payload['role'] == 'group_member'
        })
    }

    def "deleteGroup publishes a group.deleted event"() {
        given: "user is owner"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()
        def streamOps = Mock(StreamOperations)

        when: "deleting group"
        groupService.deleteGroup(testGroup.id, userId)

        then: "group is soft deleted"
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupRepository.save({ Group g -> !g.isActive }) >> testGroup

        and: "a group.deleted event is published"
        1 * stringRedisTemplate.opsForStream() >> streamOps
        1 * streamOps.add({ MapRecord record ->
            def payload = objectMapper.readValue(record.value['payload'] as String, Map)
            record.value['event_type'] == 'group.deleted' && payload['group_id'] == testGroup.id
        })
    }

    def "removeMember publishes a group.member_removed event for the removed user"() {
        given: "admin removes a regular member"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def targetMember = GroupMember.builder()
                .groupId(testGroup.id).userId(otherUserId).roleId(memberRole.id).build()
        def streamOps = Mock(StreamOperations)

        when:
        groupService.removeMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.of(targetMember)
        1 * groupMemberRepository.deleteByGroupIdAndUserId(testGroup.id, otherUserId)

        and: "a group.member_removed event is published for the removed user, not the admin"
        1 * stringRedisTemplate.opsForStream() >> streamOps
        1 * streamOps.add({ MapRecord record ->
            def payload = objectMapper.readValue(record.value['payload'] as String, Map)
            record.value['event_type'] == 'group.member_removed' &&
                    payload['group_id'] == testGroup.id &&
                    payload['user_id'] == otherUserId.toString()
        })
    }

    def "leaveMember publishes a group.member_removed event for the leaving member"() {
        given: "regular member wants to leave"
        def callerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()
        def streamOps = Mock(StreamOperations)

        when:
        groupService.leaveMember(testGroup.id, userId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        1 * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(callerMember)
        1 * groupMemberRepository.deleteByGroupIdAndUserId(testGroup.id, userId)

        and: "a group.member_removed event is published for the leaving member"
        1 * stringRedisTemplate.opsForStream() >> streamOps
        1 * streamOps.add({ MapRecord record ->
            def payload = objectMapper.readValue(record.value['payload'] as String, Map)
            record.value['event_type'] == 'group.member_removed' &&
                    payload['group_id'] == testGroup.id &&
                    payload['user_id'] == userId.toString()
        })
    }

    // ─── declineJoinRequest ───────────────────────────────────────────────────

    def "declineJoinRequest should set status to declined when caller is admin"() {
        given: "a pending join request and an admin caller"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L).groupId(testGroup.id).userId(otherUserId).status("pending").build()
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()

        when:
        groupService.declineJoinRequest(1L, userId, null)

        then:
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * joinRequestRepository.save({
            GroupJoinRequest req -> req.status == "declined" && req.reviewedBy == userId
        })
    }

    // B36: the reviewer's optional reason rides on the event as the notification message; blank is no reason, an accept sends none
    def "declineJoinRequest tells the requester with the reason trimmed, and a blank or missing reason as none (#reason)"() {
        given:
        def joinRequest = GroupJoinRequest.builder()
                .id(1L).groupId(testGroup.id).userId(otherUserId).status("pending").build()
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)

        when:
        groupService.declineJoinRequest(1L, userId, reason)

        then:
        1 * membershipEvents.joinRequestDecided(false, testGroup.id, 1L, otherUserId, userId, expected)

        where:
        reason          | expected
        "  Group full " | "Group full"
        "   "           | null
        ""              | null
        null            | null
    }

    def "declineJoinRequest announces nothing when the request does not exist"() {
        when:
        groupService.declineJoinRequest(999L, userId, "a reason")

        then:
        1 * joinRequestRepository.findById(999L) >> Optional.empty()
        0 * membershipEvents._
        thrown(NotFoundException)
    }

    def "declineJoinRequest should throw NotFoundException when request does not exist"() {
        when:
        groupService.declineJoinRequest(999L, userId, null)

        then:
        1 * joinRequestRepository.findById(999L) >> Optional.empty()
        0 * joinRequestRepository.save(_)
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_JOIN_REQUEST_NOT_FOUND'
    }

    def "declineJoinRequest should throw BadRequestException when caller is not admin"() {
        given: "a pending request and a regular-member caller"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L).groupId(testGroup.id).userId(otherUserId).status("pending").build()
        def callerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()

        when:
        groupService.declineJoinRequest(1L, userId, null)

        then:
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(callerMember)
        0 * joinRequestRepository.save(_)
        0 * membershipEvents._
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "declineJoinRequest should throw BadRequestException when request is not pending"() {
        given: "an already-accepted request and an admin caller"
        def joinRequest = GroupJoinRequest.builder()
                .id(1L).groupId(testGroup.id).userId(otherUserId).status("accepted").build()
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()

        when:
        groupService.declineJoinRequest(1L, userId, null)

        then:
        1 * joinRequestRepository.findById(1L) >> Optional.of(joinRequest)
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        0 * joinRequestRepository.save(_)
        0 * membershipEvents._
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_JOIN_REQUEST_NOT_PENDING'
    }

    // ─── addMember ────────────────────────────────────────────────────────────
    // B9: addMember no longer inserts a GroupMember row directly — it creates a self-approved
    // (pending_user) GroupInvitation that the target must still accept.

    def "addMember should create a self-approved pending_user invitation when caller is admin"() {
        given: "admin invites a friend, auto-approved"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()

        when:
        groupService.addMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> false
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * joinRequestRepository.findByGroupIdAndUserIdAndStatus(testGroup.id, otherUserId, "pending") >> Optional.empty()
        1 * invitationRepository.save({
            GroupInvitation inv -> inv.groupId == testGroup.id && inv.inviterId == userId &&
                    inv.inviteeId == otherUserId && inv.status == "pending_user" && inv.reviewedBy == userId
        }) >> { GroupInvitation inv -> inv.id = 42L; inv }
        1 * invitationInviterRepository.save(_)

        and: "no side-effect membership is created — this is still just an invitation awaiting the target"
        0 * groupMemberRepository.save(_)
        0 * joinRequestRepository.save(_)
    }

    def "addMember should auto-accept via an existing pending join request instead of creating pending_user (B11 rule 2)"() {
        given: "admin adds someone who already independently asked to join"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()
        def pendingJoinRequest = GroupJoinRequest.builder()
                .id(11L).groupId(testGroup.id).userId(otherUserId).status("pending").build()

        when:
        groupService.addMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> false
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        2 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        2 * groupMemberRepository.countByGroupId(testGroup.id) >> 1L
        1 * joinRequestRepository.findByGroupIdAndUserIdAndStatus(testGroup.id, otherUserId, "pending") >> Optional.of(pendingJoinRequest)
        1 * invitationRepository.save({ it.status == "accepted" && it.reviewedBy == userId }) >> { GroupInvitation inv -> inv.id = 43L; inv }
        1 * invitationInviterRepository.save(_)

        and: "finalizeMembership runs: capacity, member insert, welcome post crediting the admin"
        1 * groupSettingsRepository.findByGroupIdForUpdate(testGroup.id) >> Optional.of(settings)
        1 * groupMemberRepository.save({ it.userId == otherUserId && it.roleId == memberRole.id })
        1 * groupRoleRepository.findByRoleName("group_member") >> Optional.of(memberRole)
        1 * groupMemberRepository.findByGroupIdAndRoleId(testGroup.id, ownerRole.id) >> [adminMember]
        1 * postService.createSystemPost(testGroup.id, userId, _ as String, _ as SystemCode, _ as Map)
        1 * userService.getUserSummariesByIds([otherUserId, userId]) >> [(userId): testUser, (otherUserId): testUser]

        and: "the pre-existing join request is closed out as accepted, not left dangling"
        1 * joinRequestRepository.save({ it.status == "accepted" && it.reviewedBy == userId })
    }

    def "addMember should throw BadRequestException when group is at its member cap"() {
        given: "admin tries to invite a friend to a full group"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()
        def settings = GroupSettings.builder().groupId(testGroup.id).groupTypeId(defaultGroupType.id).build()

        when:
        groupService.addMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> false
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)
        1 * groupMemberRepository.countByGroupId(testGroup.id) >> defaultGroupType.maxMembers
        0 * invitationRepository.save(_)
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_MEMBER_CAPACITY_REACHED'
    }

    def "addMember should throw NotFoundException when group does not exist"() {
        when:
        groupService.addMember(999L, userId, otherUserId)

        then:
        1 * groupRepository.existsById(999L) >> false
        0 * invitationRepository.save(_)
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "addMember should throw BadRequestException when caller is not admin or owner"() {
        given: "regular member tries to invite someone"
        def callerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(memberRole.id).build()

        when:
        groupService.addMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(memberRole.id) >> Optional.of(memberRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(callerMember)
        0 * invitationRepository.save(_)
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "addMember should throw BadRequestException when target is already a member"() {
        given: "admin tries to invite a user who is already a member"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()

        when:
        groupService.addMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> true
        0 * invitationRepository.save(_)
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_ALREADY_MEMBER'
    }

    def "addMember should throw BadRequestException when admin and target are not friends"() {
        given: "admin tries to invite a non-friend"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()

        when:
        groupService.addMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> false
        0 * invitationRepository.save(_)
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_NOT_FRIENDS'
    }

    def "addMember should throw BadRequestException when target already has a pending invitation"() {
        given: "target already has an in-flight invitation to this group"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()

        when:
        groupService.addMember(testGroup.id, userId, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        _ * groupRoleRepository.findById(adminRole.id) >> Optional.of(adminRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        1 * userFriendService.areFriends(userId, otherUserId) >> true
        1 * invitationRepository.existsByGroupIdAndInviteeIdAndStatusIn(testGroup.id, otherUserId, _) >> true
        0 * invitationRepository.save(_)
        def ex = thrown(ConflictException)
        ex.errorCode == 'GROUP_INVITATION_ALREADY_PENDING'
    }

    // ─── updateMemberRole ─────────────────────────────────────────────────────

    def "updateMemberRole should promote member to admin when caller is owner"() {
        given: "owner promotes a regular member to admin"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()
        def targetMember = GroupMember.builder()
                .groupId(testGroup.id).userId(otherUserId).roleId(memberRole.id).build()

        when:
        groupService.updateMemberRole(testGroup.id, userId, otherUserId, "group_admin")

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.of(targetMember)
        1 * groupRoleRepository.findByRoleName("group_admin") >> Optional.of(adminRole)
        1 * groupMemberRepository.save({ GroupMember m -> m.roleId == adminRole.id })
    }

    def "updateMemberRole should throw BadRequestException when caller is not owner"() {
        given: "admin tries to change another member's role"
        def adminMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(adminRole.id).build()

        when:
        groupService.updateMemberRole(testGroup.id, userId, otherUserId, "group_member")

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(adminMember)
        0 * groupMemberRepository.save(_)
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_OWNER_REQUIRED'
    }

    def "updateMemberRole should throw BadRequestException when target is the owner"() {
        given: "owner tries to change the ownership target's role directly"
        def callerOwnerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()
        def targetOwnerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(otherUserId).roleId(ownerRole.id).build()

        when:
        groupService.updateMemberRole(testGroup.id, userId, otherUserId, "group_admin")

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(callerOwnerMember)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.of(targetOwnerMember)
        0 * groupMemberRepository.save(_)
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_OWNER_ROLE_PROTECTED'
    }

    def "updateMemberRole should throw BadRequestException when assigning group_owner role directly"() {
        given: "owner tries to assign the owner role via updateMemberRole instead of transferOwnership"
        def ownerMember = GroupMember.builder()
                .groupId(testGroup.id).userId(userId).roleId(ownerRole.id).build()
        def targetMember = GroupMember.builder()
                .groupId(testGroup.id).userId(otherUserId).roleId(memberRole.id).build()

        when:
        groupService.updateMemberRole(testGroup.id, userId, otherUserId, "group_owner")

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        _ * groupRoleRepository.findByRoleName("group_owner") >> Optional.of(ownerRole)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(ownerMember)
        _ * groupMemberRepository.findByGroupIdAndUserId(testGroup.id, otherUserId) >> Optional.of(targetMember)
        0 * groupMemberRepository.save(_)
        def ex = thrown(BadRequestException)
        ex.errorCode == 'GROUP_OWNER_ROLE_PROTECTED'
    }

    // ─── getGroupMembers ──────────────────────────────────────────────────────

    def "getGroupMembers should return page of members when group exists"() {
        given: "a group with one member"
        def pageable = PageRequest.of(0, 10)
        def membership = GroupMember.builder()
                .id(1L).groupId(testGroup.id).userId(otherUserId).roleId(memberRole.id).build()
        def membersPage = new PageImpl<>([membership])

        when:
        def result = groupService.getGroupMembers(testGroup.id, userId, pageable)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.findByGroupId(testGroup.id, pageable) >> membersPage
        // page-level batching: one getUsersByIds call and one findAllById call for the whole page
        1 * userService.getUserSummariesByIds([otherUserId]) >> [(otherUserId): testUser]
        1 * groupRoleRepository.findAllById([memberRole.id]) >> [memberRole]

        and:
        result.totalElements == 1
        result.content[0].userId == otherUserId
        result.content[0].roleName == "group_member"
    }

    def "getGroupMembers should throw NotFoundException when group does not exist"() {
        given:
        def pageable = PageRequest.of(0, 10)

        when:
        groupService.getGroupMembers(999L, userId, pageable)

        then:
        1 * groupRepository.existsById(999L) >> false
        0 * groupMemberRepository.findByGroupId(_, _)
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    // ─── getGroupSettings ─────────────────────────────────────────────────────

    def "getGroupSettings should return settings when caller is a member"() {
        given: "existing settings for the group"
        def settings = GroupSettings.builder()
                .id(1L).groupId(testGroup.id)
                .allowMemberPosts(true).requirePostApproval(false).allowMemberInvites(false)
                .groupTypeId(defaultGroupType.id)
                .build()

        when:
        def result = groupService.getGroupSettings(testGroup.id, userId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, userId) >> true
        1 * groupSettingsRepository.findByGroupId(testGroup.id) >> Optional.of(settings)
        1 * groupTypeRepository.findById(defaultGroupType.id) >> Optional.of(defaultGroupType)

        and:
        result != null
        result.allowMemberPosts == true
        result.requirePostApproval == false
        result.maxMembers == defaultGroupType.maxMembers
    }

    def "getGroupSettings should throw NotFoundException when group does not exist"() {
        when:
        groupService.getGroupSettings(999L, userId)

        then:
        1 * groupRepository.existsById(999L) >> false
        0 * groupSettingsRepository.findByGroupId(_)
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "getGroupSettings should throw BadRequestException when caller is not a member"() {
        when:
        groupService.getGroupSettings(testGroup.id, otherUserId)

        then:
        1 * groupRepository.existsById(testGroup.id) >> true
        1 * groupMemberRepository.existsByGroupIdAndUserId(testGroup.id, otherUserId) >> false
        0 * groupSettingsRepository.findByGroupId(_)
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_MEMBER_REQUIRED'
    }

    def "getUserJoinRequests should return pending requests for the caller"() {
        given: "a pending join request with no reviewedBy"
        def pageable = PageRequest.of(0, 10)
        def joinRequest = GroupJoinRequest.builder()
                .id(1L).groupId(testGroup.id).userId(userId).status("pending")
                .message("Let me in").createdAt(Instant.now()).build()
        def requestsPage = new PageImpl<>([joinRequest])

        when:
        def result = groupService.getUserJoinRequests(userId, pageable)

        then:
        1 * joinRequestRepository.findByUserIdAndStatus(userId, "pending", pageable) >> requestsPage
        // page-level batching: one findAllById call (groupName) and one batched getUsersByIds call
        1 * groupRepository.findAllById([testGroup.id]) >> [testGroup]
        1 * userService.getUserSummariesByIds([userId]) >> [(userId): testUser]

        and:
        result.totalElements == 1
        result.content[0].status == "pending"
        result.content[0].groupName == testGroup.groupName
    }

    def "getUserJoinRequests should return empty page when user has no pending requests"() {
        given:
        def pageable = PageRequest.of(0, 10)

        when:
        def result = groupService.getUserJoinRequests(userId, pageable)

        then:
        1 * joinRequestRepository.findByUserIdAndStatus(userId, "pending", pageable) >> new PageImpl<>([])
        0 * groupRepository.findAllById(_)
        0 * userService.getUserSummariesByIds(_)

        and:
        result.totalElements == 0
        result.content.isEmpty()
    }

    // ── B26: getSuggestedGroups / getPublicActiveGroupIds ─────────────────────────────────

    private static SuggestedGroupCandidate candidate(long id, Instant createdAt, long members) {
        new SuggestedGroupCandidate(id, createdAt, members)
    }

    private SuggestedGroupRow groupRow(long id) {
        new SuggestedGroupRow(id, 1L, "Group " + id, "a" + id, null, 1L, 10L)
    }

    /** The unfiltered call: no keyword, no sports, no place. */
    private Page<SuggestedGroupResponse> suggested(Pageable pageable = PageRequest.of(0, 10)) {
        groupService.getSuggestedGroups(userId, null, null, null, null, pageable)
    }

    def "getSuggestedGroups: groups with an active broadcast come first (newest first), then the rest newest group first; light step for all, texts for the page only"() {
        given: "four candidates; groups 1 and 3 have a broadcast (3 is newer); 2 and 4 have none (4 is the newer group)"
        def base = Instant.parse("2026-12-01T00:00:00Z")
        def candidates = [candidate(1, base.plusSeconds(10), 3), candidate(2, base.plusSeconds(30), 5),
                          candidate(3, base.plusSeconds(20), 1), candidate(4, base.plusSeconds(40), 2)]
        groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> candidates

        when:
        def page = suggested()

        then: "step 1 asks for the broadcast TIMES of every candidate, step 2 for the TEXTS of the page's broadcast groups only"
        1 * postService.getActiveBroadcastCreatedAt([1L, 2L, 3L, 4L]) >> [(1L): base.plusSeconds(100), (3L): base.plusSeconds(200)]
        1 * postService.getActiveBroadcastContents({ it as Set == [3L, 1L] as Set }) >> [(1L): "Join us 1", (3L): "Join us 3"]
        1 * groupRepository.findSuggestedGroupRows(_) >> { args -> args[0].collect { groupRow(it as long) } }
        0 * userService._

        and: "the order and the totals"
        page.content*.id == [3L, 1L, 4L, 2L]
        page.totalElements == 4

        and: "the card fields: the text of a group that has a broadcast, null for one that has none; the place ids and member count"
        page.content[0].broadcastContent == "Join us 3"
        page.content[1].broadcastContent == "Join us 1"
        page.content[2].broadcastContent == null
        page.content[3].broadcastContent == null
        page.content*.memberCount == [1, 3, 2, 5]
        page.content[0].countryId == 1L
        page.content[0].regionId == 10L
        page.content[0].groupName == "Group 3"
        page.content[0].avatarUrl == "a3"
    }

    def "getSuggestedGroups: the newest broadcast is on top whatever the age of its group, even among thousands of candidates"() {
        given: "1,500 candidates; group 1 is the OLDEST group and is the only one with a broadcast"
        def base = Instant.parse("2026-12-01T00:00:00Z")
        def candidates = (1..1500).collect { long id -> candidate(id, base.plusSeconds(id), 1) }
        groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> candidates

        when:
        def page = suggested()

        then: "every candidate is asked about, with no cut by group age"
        1 * postService.getActiveBroadcastCreatedAt({ it.size() == 1500 }) >> [(1L): base.plusSeconds(99999)]
        1 * postService.getActiveBroadcastContents([1L]) >> [(1L): "Join us 1"]
        1 * groupRepository.findSuggestedGroupRows(_) >> { args -> args[0].collect { groupRow(it as long) } }

        and: "the oldest group is first because it has the newest broadcast; the rest follow newest group first; the total counts everyone"
        page.content*.id == [1L, 1500L, 1499L, 1498L, 1497L, 1496L, 1495L, 1494L, 1493L, 1492L]
        page.content[0].broadcastContent == "Join us 1"
        page.totalElements == 1500
    }

    def "getSuggestedGroups: pages by page number over the same order, and a page past the end is empty without reading any group row"() {
        given:
        def base = Instant.parse("2026-12-01T00:00:00Z")
        groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> [candidate(1, base.plusSeconds(10), 3), candidate(2, base.plusSeconds(30), 5),
                                                                                    candidate(3, base.plusSeconds(20), 1), candidate(4, base.plusSeconds(40), 2)]
        postService.getActiveBroadcastCreatedAt(_) >> [(1L): base.plusSeconds(100), (3L): base.plusSeconds(200)]
        postService.getActiveBroadcastContents(_) >> { args -> args[0].collectEntries { [(it): "text " + it] } }
        groupRepository.findSuggestedGroupRows(_) >> { args -> args[0].collect { groupRow(it as long) } }

        expect: "page 0 of size 2 is [3, 1], page 1 is [4, 2], both with the total of 4"
        suggested(PageRequest.of(0, 2)).content*.id == [3L, 1L]
        suggested(PageRequest.of(1, 2)).content*.id == [4L, 2L]
        suggested(PageRequest.of(1, 2)).totalElements == 4

        when: "a page past the end"
        def past = suggested(PageRequest.of(2, 2))

        then: "nothing else is read for it"
        past.content.isEmpty()
        past.totalElements == 4
        0 * groupRepository.findSuggestedGroupRows(_)
        0 * postService.getActiveBroadcastContents(_)
    }

    def "getSuggestedGroups: the broadcast texts are fetched for the groups of the page only, not for every group that has one"() {
        given: "four groups, all with a broadcast (4 newest, then 3, 2, 1); the page holds two"
        def base = Instant.parse("2026-12-01T00:00:00Z")
        groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> (1..4).collect { long id -> candidate(id, base.plusSeconds(id), 1) }

        when:
        def page = suggested(PageRequest.of(0, 2))

        then: "the light step covers all four, the texts only the two on the page"
        1 * postService.getActiveBroadcastCreatedAt([1L, 2L, 3L, 4L]) >> [(1L): base.plusSeconds(10), (2L): base.plusSeconds(20), (3L): base.plusSeconds(30), (4L): base.plusSeconds(40)]
        1 * postService.getActiveBroadcastContents({ it as Set == [4L, 3L] as Set }) >> [(4L): "t4", (3L): "t3"]
        1 * groupRepository.findSuggestedGroupRows(_) >> { args -> args[0].collect { groupRow(it as long) } }
        page.content*.id == [4L, 3L]
        page.totalElements == 4
    }

    def "getSuggestedGroups: a page whose groups have no broadcast does not ask for any text"() {
        given:
        def base = Instant.parse("2026-12-01T00:00:00Z")
        groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> [candidate(1, base, 2), candidate(2, base.plusSeconds(1), 2)]
        postService.getActiveBroadcastCreatedAt(_) >> [:]
        groupRepository.findSuggestedGroupRows(_) >> { args -> args[0].collect { groupRow(it as long) } }

        when:
        def page = suggested()

        then:
        0 * postService.getActiveBroadcastContents(_)
        page.content*.id == [2L, 1L]
        page.content*.broadcastContent == [null, null]
    }

    def "getSuggestedGroups: the filters are passed to the query normalised: a blank keyword and an empty sport list are no filter, the keyword is trimmed"() {
        when:
        groupService.getSuggestedGroups(userId, "  smash  ", [7L, 8L], null, null, PageRequest.of(0, 10))

        then: "trimmed keyword, the sports as they are"
        1 * groupRepository.findSuggestedCandidates(userId, [7L, 8L], "smash", null, null) >> []

        when:
        groupService.getSuggestedGroups(userId, "   ", [], null, null, PageRequest.of(0, 10))

        then: "blank keyword and empty sports are null: no filter"
        1 * groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> []

        when:
        groupService.getSuggestedGroups(userId, null, null, null, null, PageRequest.of(0, 10))

        then:
        1 * groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> []
    }

    def "getSuggestedGroups: the narrower place wins and there is no fallback: a region ignores the country, a country alone is a country filter, neither is none"() {
        when: "a region and a country"
        groupService.getSuggestedGroups(userId, null, null, 1L, 10L, PageRequest.of(0, 10))

        then: "only the region is asked for (a region is in one country), and only once: an empty answer is not widened"
        1 * groupRepository.findSuggestedCandidates(userId, null, null, null, 10L) >> []
        0 * groupRepository.findSuggestedCandidates(*_)

        when: "a country only"
        groupService.getSuggestedGroups(userId, null, null, 1L, null, PageRequest.of(0, 10))

        then:
        1 * groupRepository.findSuggestedCandidates(userId, null, null, 1L, null) >> []
        0 * groupRepository.findSuggestedCandidates(*_)

        when: "a region only"
        groupService.getSuggestedGroups(userId, null, null, null, 10L, PageRequest.of(0, 10))

        then:
        1 * groupRepository.findSuggestedCandidates(userId, null, null, null, 10L) >> []
        0 * groupRepository.findSuggestedCandidates(*_)
    }

    def "getSuggestedGroups: no candidate means no broadcast lookup, no group read and an empty page"() {
        when:
        def none = suggested()

        then:
        1 * groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> []
        0 * postService.getActiveBroadcastCreatedAt(_)
        0 * postService.getActiveBroadcastContents(_)
        0 * groupRepository.findSuggestedGroupRows(_)
        0 * userService._
        none.content.isEmpty()
    }

    def "getSuggestedGroups: a group deleted between the candidate read and the row read is skipped"() {
        given:
        def base = Instant.parse("2026-12-01T00:00:00Z")
        groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> [candidate(1, base, 2), candidate(2, base.plusSeconds(1), 2)]
        postService.getActiveBroadcastCreatedAt(_) >> [:]
        groupRepository.findSuggestedGroupRows(_) >> [groupRow(1)]

        when:
        def page = suggested()

        then:
        page.content*.id == [1L]
    }

    def "getPublicActiveGroupIds: null or empty is empty with no query, otherwise the repository answer"() {
        expect:
        groupService.getPublicActiveGroupIds(null) == []
        groupService.getPublicActiveGroupIds([]) == []

        when:
        def ids = groupService.getPublicActiveGroupIds([1L, 2L, 3L])

        then:
        1 * groupRepository.findPublicActiveGroupIds([1L, 2L, 3L]) >> [1L, 3L]
        ids == [1L, 3L]
    }

    // ── B28: the group's sport ────────────────────────────────────────────────

    def "B28 getGroupSportId returns the group's sport from one projection read"() {
        when:
        def sportId = groupService.getGroupSportId(5L)

        then:
        1 * groupRepository.findSportIdById(5L) >> [7L]
        0 * groupRepository.findById(_)
        sportId == 7L
    }

    def "B28 getGroupSportId is null for a group with no sport and for an unknown id"() {
        when:
        def noSport = groupService.getGroupSportId(5L)
        def unknown = groupService.getGroupSportId(6L)

        then:
        1 * groupRepository.findSportIdById(5L) >> [null]
        1 * groupRepository.findSportIdById(6L) >> []
        noSport == null
        unknown == null
    }

    // ---------------------------------------------------------------------------------------------------------------
    // B35: a group's avatar and cover come from an uploaded mediaId (dedicated PUT/DELETE, signed reads in one batch per page)
    // ---------------------------------------------------------------------------------------------------------------

    private GroupMember pictureManager(Integer roleId) {
        GroupMember.builder().groupId(testGroup.id).userId(userId).roleId(roleId).build()
    }

    /** Stubs the owner/admin permission lookups (canManageMembers) for the caller. */
    private void callerHasRole(GroupRole role) {
        groupMemberRepository.findByGroupIdAndUserId(testGroup.id, userId) >> Optional.of(pictureManager(role.id))
        groupRoleRepository.findById(role.id) >> Optional.of(role)
    }

    def "B35 setGroupPicture AVATAR claims the media for the caller as GROUP_AVATAR, releases the old one, stores the id and clears the legacy URL"() {
        given: "an owner and a group that has an old uploaded avatar and a legacy URL"
        callerHasRole(ownerRole)
        def oldMedia = UUID.randomUUID()
        def newMedia = UUID.randomUUID()
        testGroup.avatarMediaId = oldMedia
        testGroup.avatarUrl = "https://old.example/a.png"

        when:
        def response = groupService.setGroupPicture(testGroup.id, userId, com.sportconnect.group.api.dto.GroupPicture.AVATAR, newMedia)

        then: "the row is locked, the caller must be active"
        1 * groupRepository.findActiveByIdForUpdate(testGroup.id) >> Optional.of(testGroup)
        1 * userService.getActiveUserIds({ it as Set == [userId] as Set }) >> ([userId] as Set)

        and: "claim for this caller and purpose, the old picture released, in that order"
        1 * mediaService.claim(newMedia, userId, com.sportconnect.media.api.model.MediaPurpose.GROUP_AVATAR)
        1 * mediaService.release(oldMedia)
        1 * groupRepository.save({ Group g -> g.avatarMediaId == newMedia && g.avatarUrl == null }) >> testGroup

        and: "the reply carries the new signed URL, from one batch call"
        1 * mediaService.getUrls({ it as Set == [newMedia] as Set }) >> [(newMedia): "https://signed.example/new"]
        response.avatarUrl == "https://signed.example/new"
    }

    def "B35 setGroupPicture COVER uses the GROUP_COVER purpose and leaves the avatar alone"() {
        given:
        callerHasRole(adminRole)
        def avatar = UUID.randomUUID()
        def cover = UUID.randomUUID()
        testGroup.avatarMediaId = avatar

        when:
        groupService.setGroupPicture(testGroup.id, userId, com.sportconnect.group.api.dto.GroupPicture.COVER, cover)

        then:
        1 * groupRepository.findActiveByIdForUpdate(testGroup.id) >> Optional.of(testGroup)
        1 * userService.getActiveUserIds(_) >> ([userId] as Set)
        1 * mediaService.claim(cover, userId, com.sportconnect.media.api.model.MediaPurpose.GROUP_COVER)
        0 * mediaService.release(_)
        1 * groupRepository.save({ Group g -> g.coverMediaId == cover && g.avatarMediaId == avatar }) >> testGroup
        1 * mediaService.getUrls(_) >> [:]
    }

    def "B35 setGroupPicture with the id the group already has is nothing to do (no claim, no release)"() {
        given:
        callerHasRole(ownerRole)
        def same = UUID.randomUUID()
        testGroup.coverMediaId = same

        when:
        groupService.setGroupPicture(testGroup.id, userId, com.sportconnect.group.api.dto.GroupPicture.COVER, same)

        then:
        1 * groupRepository.findActiveByIdForUpdate(testGroup.id) >> Optional.of(testGroup)
        1 * userService.getActiveUserIds(_) >> ([userId] as Set)
        0 * mediaService.claim(_, _, _)
        0 * mediaService.release(_)
        1 * groupRepository.save(_ as Group) >> testGroup
        1 * mediaService.getUrls(_) >> [:]
    }

    def "B35 setGroupPicture by a plain member is refused with GROUP_ADMIN_REQUIRED before anything is claimed"() {
        given:
        callerHasRole(memberRole)

        when:
        groupService.setGroupPicture(testGroup.id, userId, com.sportconnect.group.api.dto.GroupPicture.AVATAR, UUID.randomUUID())

        then:
        1 * groupRepository.findActiveByIdForUpdate(testGroup.id) >> Optional.of(testGroup)
        0 * mediaService.claim(_, _, _)
        0 * mediaService.release(_)
        0 * groupRepository.save(_)
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "B35 setGroupPicture by a deactivated owner is refused before claim (explicit active check, not the filter)"() {
        given: "an owner whose account is deactivated"
        callerHasRole(ownerRole)

        when:
        groupService.setGroupPicture(testGroup.id, userId, com.sportconnect.group.api.dto.GroupPicture.AVATAR, UUID.randomUUID())

        then:
        1 * groupRepository.findActiveByIdForUpdate(testGroup.id) >> Optional.of(testGroup)
        1 * userService.getActiveUserIds(_) >> ([] as Set)
        0 * mediaService.claim(_, _, _)
        0 * groupRepository.save(_)
        def ex = thrown(ForbiddenException)
        ex.errorCode == 'GROUP_ADMIN_REQUIRED'
    }

    def "B35 setGroupPicture on a missing or inactive group is GROUP_NOT_FOUND, checked before the permission"() {
        when:
        groupService.setGroupPicture(999L, userId, com.sportconnect.group.api.dto.GroupPicture.AVATAR, UUID.randomUUID())

        then:
        1 * groupRepository.findActiveByIdForUpdate(999L) >> Optional.empty()
        0 * groupMemberRepository._
        0 * mediaService.claim(_, _, _)
        def ex = thrown(NotFoundException)
        ex.errorCode == 'GROUP_NOT_FOUND'
    }

    def "B35 removeGroupPicture releases the uploaded picture and clears the id and the legacy URL"() {
        given:
        callerHasRole(ownerRole)
        def media = UUID.randomUUID()
        testGroup.coverMediaId = media
        testGroup.coverUrl = "https://legacy.example/c.png"

        when:
        def response = groupService.removeGroupPicture(testGroup.id, userId, com.sportconnect.group.api.dto.GroupPicture.COVER)

        then:
        1 * groupRepository.findActiveByIdForUpdate(testGroup.id) >> Optional.of(testGroup)
        1 * userService.getActiveUserIds(_) >> ([userId] as Set)
        1 * mediaService.release(media)
        1 * groupRepository.save({ Group g -> g.coverMediaId == null && g.coverUrl == null }) >> testGroup
        0 * mediaService.getUrls(_)
        response.coverUrl == null
    }

    def "B35 removeGroupPicture on a group with no picture releases nothing"() {
        given:
        callerHasRole(ownerRole)

        when:
        groupService.removeGroupPicture(testGroup.id, userId, com.sportconnect.group.api.dto.GroupPicture.AVATAR)

        then:
        1 * groupRepository.findActiveByIdForUpdate(testGroup.id) >> Optional.of(testGroup)
        1 * userService.getActiveUserIds(_) >> ([userId] as Set)
        0 * mediaService.release(_)
        1 * groupRepository.save(_ as Group) >> testGroup
    }

    def "B35 updateGroup refuses a raw avatarUrl that is not the stored one, and saves nothing"() {
        given:
        callerHasRole(ownerRole)
        testGroup.avatarUrl = "https://legacy.example/a.png"
        def request = UpdateGroupRequest.builder().avatarUrl("https://evil.example/x.png").build()

        when:
        groupService.updateGroup(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        0 * groupRepository.save(_)
        def ex = thrown(BadRequestException)
        ex.errorCode == 'MEDIA_RAW_URL_NOT_ALLOWED'
        testGroup.avatarUrl == "https://legacy.example/a.png"
    }

    def "B35 updateGroupGeneralData accepts the stored legacy URL echoed back and never changes it"() {
        given:
        callerHasRole(ownerRole)
        testGroup.coverUrl = "https://legacy.example/c.png"
        def request = UpdateGroupGeneralDataRequest.builder().coverUrl("https://legacy.example/c.png").description("New text").build()

        when:
        groupService.updateGroupGeneralData(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        1 * groupRepository.save({ Group g -> g.coverUrl == "https://legacy.example/c.png" && g.description == "New text" }) >> testGroup
    }

    def "B35 updateGroupGeneralData refuses a raw coverUrl for a group whose cover is an uploaded picture (its stored legacy string is empty)"() {
        given:
        callerHasRole(ownerRole)
        testGroup.coverMediaId = UUID.randomUUID()
        def request = UpdateGroupGeneralDataRequest.builder().coverUrl("https://signed.example/old").build()

        when:
        groupService.updateGroupGeneralData(testGroup.id, userId, request)

        then:
        1 * groupRepository.findByIdAndIsActiveTrue(testGroup.id) >> Optional.of(testGroup)
        0 * groupRepository.save(_)
        thrown(BadRequestException)
    }

    def "B35 createGroup refuses a raw avatarUrl (a new group has no stored URL to echo)"() {
        given:
        def request = CreateGroupRequest.builder().sportId(1L).groupName("Brand New").avatarUrl("https://x.example/a.png").build()

        when:
        groupService.createGroup(userId, request)

        then:
        0 * groupRepository.existsByGroupName(_)
        0 * groupRepository.save(_)
        def ex = thrown(BadRequestException)
        ex.errorCode == 'MEDIA_RAW_URL_NOT_ALLOWED'
    }

    def "B35 getPublicGroups resolves the avatars of the whole page with ONE getUrls call and falls back to the legacy string"() {
        given: "three public groups: two with an uploaded avatar, one with a legacy URL"
        def m1 = UUID.randomUUID()
        def m2 = UUID.randomUUID()
        def g1 = Group.builder().id(11L).groupName("G11").createdBy(userId).avatarMediaId(m1).build()
        def g2 = Group.builder().id(12L).groupName("G12").createdBy(userId).avatarMediaId(m2).build()
        def g3 = Group.builder().id(13L).groupName("G13").createdBy(userId).avatarUrl("https://legacy.example/g13.png").build()
        def pageable = PageRequest.of(0, 10)
        def rawPage = new PageImpl<Object[]>([[g1, 1L] as Object[], [g2, 2L] as Object[], [g3, 3L] as Object[]])

        when:
        def result = groupService.getPublicGroups(null, null, null, null, pageable)

        then:
        1 * groupRepository.searchPublicGroupsAnon(null, null, pageable) >> rawPage
        1 * userService.getUserSummariesByIds(_) >> [(userId): testUser]
        1 * mediaService.getUrls({ it as Set == [m1, m2] as Set }) >> [(m1): "signed-1", (m2): "signed-2"]
        0 * mediaService.getUrls(_)

        and:
        result.content.collectEntries { [(it.id): it.avatarUrl] } == [11L: "signed-1", 12L: "signed-2", 13L: "https://legacy.example/g13.png"]
    }

    def "B35 getSuggestedGroups resolves the card avatars of the page with ONE getUrls call"() {
        given: "two candidates, one with an uploaded avatar"
        def base = Instant.parse("2026-12-01T00:00:00Z")
        def m1 = UUID.randomUUID()
        groupRepository.findSuggestedCandidates(userId, null, null, null, null) >> [candidate(1, base.plusSeconds(10), 3), candidate(2, base.plusSeconds(30), 5)]
        postService.getActiveBroadcastCreatedAt(_) >> [:]

        when:
        def page = suggested()

        then:
        1 * groupRepository.findSuggestedGroupRows(_) >> [
                new SuggestedGroupRow(1L, 1L, "Group 1", "legacy-1", m1, 1L, 10L),
                new SuggestedGroupRow(2L, 1L, "Group 2", "legacy-2", null, 1L, 10L)]
        1 * mediaService.getUrls({ it as Set == [m1] as Set }) >> [(m1): "signed-1"]
        page.content.collectEntries { [(it.id): it.avatarUrl] } == [1L: "signed-1", 2L: "legacy-2"]
    }
}
