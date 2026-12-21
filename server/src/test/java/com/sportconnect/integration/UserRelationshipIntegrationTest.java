package com.sportconnect.integration;

import com.sportconnect.user.api.dto.FriendRequestStatus;
import com.sportconnect.user.entity.FriendRequest;
import com.sportconnect.user.entity.Friendship;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.FriendRequestRepository;
import com.sportconnect.user.repository.FriendshipRepository;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.anonymous;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * U36 end-to-end coverage of {@code GET /api/users/{userId}/relationship}: a real Keycloak-signed
 * token through the real filter chain, the real controller and the real friend tables. The Spock
 * spec proves the branch order with mocked repositories; this proves the request pipeline: the
 * route is authenticated, a deactivated caller is refused by the gate, each state carries the real
 * request id, and the exception-to-HTTP mapping is the one the client expects.
 */
class UserRelationshipIntegrationTest extends BaseIT {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private FriendRequestRepository friendRequestRepository;

    @Autowired
    private FriendshipRepository friendshipRepository;

    private UUID caller;
    private UUID target;

    @BeforeEach
    void setUp() {
        clearFriendTables();
        caller = createUserWithRoles(true, "USER");
        target = createUserWithRoles(true, "USER");
    }

    @AfterEach
    void tearDown() {
        clearFriendTables();
    }

    private void clearFriendTables() {
        friendRequestRepository.deleteAll();
        friendshipRepository.deleteAll();
    }

    private UUID savePending(UUID sender, UUID receiver, FriendRequestStatus status) {
        return friendRequestRepository.save(FriendRequest.builder()
                .senderId(sender).receiverId(receiver).status(status).build()).getId();
    }

    @Test
    void withoutAuth_isUnauthorized() throws Exception {
        mockMvc.perform(get("/api/users/{id}/relationship", target).with(anonymous()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void strangers_areNone_withNoRequestId() throws Exception {
        mockMvc.perform(get("/api/users/{id}/relationship", target).header("Authorization", bearer(caller)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("NONE"))
                .andExpect(jsonPath("$.data.requestId").doesNotExist());
    }

    @Test
    void friends_areFriends_withNoRequestId() throws Exception {
        friendshipRepository.save(Friendship.builder().userId(caller).friendId(target).build());
        friendshipRepository.save(Friendship.builder().userId(target).friendId(caller).build());

        mockMvc.perform(get("/api/users/{id}/relationship", target).header("Authorization", bearer(caller)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("FRIENDS"))
                .andExpect(jsonPath("$.data.requestId").doesNotExist());
    }

    @Test
    void aRequestTheCallerSent_isPendingSent_withItsId() throws Exception {
        UUID requestId = savePending(caller, target, FriendRequestStatus.PENDING);

        mockMvc.perform(get("/api/users/{id}/relationship", target).header("Authorization", bearer(caller)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING_SENT"))
                .andExpect(jsonPath("$.data.requestId").value(requestId.toString()));
    }

    @Test
    void aRequestTheCallerReceived_isPendingReceived_withItsId_andTheOtherSideSeesSent() throws Exception {
        UUID requestId = savePending(target, caller, FriendRequestStatus.PENDING);

        mockMvc.perform(get("/api/users/{id}/relationship", target).header("Authorization", bearer(caller)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING_RECEIVED"))
                .andExpect(jsonPath("$.data.requestId").value(requestId.toString()));

        mockMvc.perform(get("/api/users/{id}/relationship", caller).header("Authorization", bearer(target)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING_SENT"))
                .andExpect(jsonPath("$.data.requestId").value(requestId.toString()));
    }

    @Test
    void aDeclinedOrCancelledRequest_isNone() throws Exception {
        savePending(caller, target, FriendRequestStatus.DECLINED);
        savePending(target, caller, FriendRequestStatus.CANCELLED);

        mockMvc.perform(get("/api/users/{id}/relationship", target).header("Authorization", bearer(caller)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("NONE"))
                .andExpect(jsonPath("$.data.requestId").doesNotExist());
    }

    @Test
    void lookingUpOneself_isNone() throws Exception {
        mockMvc.perform(get("/api/users/{id}/relationship", caller).header("Authorization", bearer(caller)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("NONE"));
    }

    @Test
    void anUnknownTarget_is404() throws Exception {
        mockMvc.perform(get("/api/users/{id}/relationship", UUID.randomUUID()).header("Authorization", bearer(caller)))
                .andExpect(status().isNotFound());
    }

    @Test
    void aDeactivatedTarget_isNone_evenWithAFriendshipAndAPendingRequestOnFile() throws Exception {
        friendshipRepository.save(Friendship.builder().userId(caller).friendId(target).build());
        savePending(target, caller, FriendRequestStatus.PENDING);
        User t = userRepository.findById(target).orElseThrow();
        t.setIsActive(false);
        userRepository.save(t);

        mockMvc.perform(get("/api/users/{id}/relationship", target).header("Authorization", bearer(caller)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("NONE"))
                .andExpect(jsonPath("$.data.requestId").doesNotExist());
    }

    @Test
    void aDeactivatedCaller_isRefused() throws Exception {
        UUID gone = createUserWithRoles(false, "USER");

        mockMvc.perform(get("/api/users/{id}/relationship", target).header("Authorization", bearer(gone)))
                .andExpect(status().isUnauthorized());
    }
}
