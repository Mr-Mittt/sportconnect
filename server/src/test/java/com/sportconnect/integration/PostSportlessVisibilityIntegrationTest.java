package com.sportconnect.integration;

import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.Friendship;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.FriendshipRepository;
import com.sportconnect.user.repository.UserRepository;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.anonymous;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A21 through the real pipeline (MockMvc, real {@code PostGate}, real friendship rows, H2): a {@code USER_FEED} post with no
 * sport is readable only by its author and an accepted friend, whatever its {@code visibility} says. A stranger and an anonymous
 * reader get the same answer as for any post they may not see, on the post read (B11), its comments, and the share card (B12),
 * which falls back to the generic card. The same post with a sport stays public.
 */
class PostSportlessVisibilityIntegrationTest extends RedisBaseIT {

    @Autowired private PostRepository postRepository;
    @Autowired private PostLikeRepository postLikeRepository;
    @Autowired private CommentRepository commentRepository;
    @Autowired private FriendshipRepository friendshipRepository;
    @Autowired private UserRepository userRepository;

    private UUID authorId;
    private UUID friendId;
    private UUID strangerId;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        authorId = createUser("author");
        friendId = createUser("friend");
        strangerId = createUser("stranger");
        // one row per direction, as the real friend flow stores them
        friendshipRepository.save(Friendship.builder().userId(authorId).friendId(friendId).build());
        friendshipRepository.save(Friendship.builder().userId(friendId).friendId(authorId).build());
    }

    @AfterEach
    void cleanup() {
        commentRepository.deleteAll();
        postLikeRepository.deleteAll();
        postRepository.deleteAll();
        friendshipRepository.deleteAll();
        userRepository.deleteAll();
    }

    private UUID createUser(String label) {
        User user = new User();
        user.setUsername(label + "_" + UUID.randomUUID());
        user.setEmail(label + "_" + System.nanoTime() + "@example.com");
        user.setFirstName(label);
        user.setLastName("User");
        user.setIsEmailVerified(false);
        user.setIsActive(true);
        return userRepository.save(user).getId();
    }

    private Post post(Long sportId, String visibility) {
        return postRepository.save(Post.builder()
                .userId(authorId).postType(PostType.USER_FEED).content("hello from a post")
                .sportId(sportId).visibility(visibility).isActive(true).build());
    }

    @Test
    void sportlessPublicPost_isReadableByItsAuthor() throws Exception {
        Post p = post(null, "public");
        authenticateAs(authorId);

        mockMvc.perform(get("/api/posts/{id}", p.getId())).andExpect(status().isOk());
    }

    @Test
    void sportlessPublicPost_isReadableByAFriend_includingItsComments() throws Exception {
        Post p = post(null, "public");
        authenticateAs(friendId);

        mockMvc.perform(get("/api/posts/{id}", p.getId())).andExpect(status().isOk());
        mockMvc.perform(get("/api/posts/{id}/comments", p.getId())).andExpect(status().isOk());
    }

    @Test
    void sportlessPublicPost_isForbiddenToAStranger_onThePostAndItsComments() throws Exception {
        Post p = post(null, "public");
        authenticateAs(strangerId);

        mockMvc.perform(get("/api/posts/{id}", p.getId())).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/posts/{id}/comments", p.getId())).andExpect(status().isForbidden());
    }

    @Test
    void sportlessPublicPost_isForbiddenToAnAnonymousReader_onThePostAndItsComments() throws Exception {
        Post p = post(null, "public");

        mockMvc.perform(get("/api/posts/{id}", p.getId()).with(anonymous())).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/posts/{id}/comments", p.getId()).with(anonymous())).andExpect(status().isForbidden());
    }

    @Test
    void sportlessPublicPost_getsTheGenericShareCard_notARealOne() throws Exception {
        Post p = post(null, "public");

        String html = mockMvc.perform(get("/api/share/posts/{id}", p.getId()).with(anonymous()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        assertThat(html).contains("<meta property=\"og:title\" content=\"YourSport\">");
        assertThat(html).doesNotContain("hello from a post");
    }

    @Test
    void sportlessPrivatePost_isForbiddenToAFriend() throws Exception {
        Post p = post(null, "private");
        authenticateAs(friendId);

        mockMvc.perform(get("/api/posts/{id}", p.getId())).andExpect(status().isForbidden());
    }

    @Test
    void sportlessPrivatePost_isReadableByItsAuthor() throws Exception {
        Post p = post(null, "private");
        authenticateAs(authorId);

        mockMvc.perform(get("/api/posts/{id}", p.getId())).andExpect(status().isOk());
    }

    @Test
    void publicPostWithASport_isStillReadableByAStrangerAndAnAnonymousReader_andGetsARealCard() throws Exception {
        Post p = post(7L, "public");

        authenticateAs(strangerId);
        mockMvc.perform(get("/api/posts/{id}", p.getId())).andExpect(status().isOk());
        mockMvc.perform(get("/api/posts/{id}", p.getId()).with(anonymous())).andExpect(status().isOk());

        String html = mockMvc.perform(get("/api/share/posts/{id}", p.getId()).with(anonymous()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(html).contains("hello from a post");
    }
}
