package com.sportconnect.integration;

import com.sportconnect.group.entity.Group;
import com.sportconnect.group.repository.GroupRepository;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.anonymous;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B12: the link-preview card of a shared post, through the real filter chain, the real {@code PostGate} and the real
 * database. A public {@code USER_FEED} post gets a real card; every other case must come back as the byte-identical
 * generic card, so the page never says whether a post exists.
 */
class PostSharePreviewIntegrationTest extends RedisBaseIT {

    // application.yml default for app.public-base-url
    private static final String BASE = "http://localhost:5173";

    @Autowired
    private PostRepository postRepository;

    @Autowired
    private GroupRepository groupRepository;

    @Autowired
    private UserRepository userRepository;

    private UUID authorId;

    @BeforeEach
    @Override
    public void baseSetup() {
        super.baseSetup();
        User user = new User();
        user.setUsername("author_" + UUID.randomUUID());
        user.setEmail("author_" + System.nanoTime() + "@example.com");
        user.setFirstName("Linh");
        user.setLastName("Tran");
        user.setIsEmailVerified(false);
        user.setIsActive(true);
        authorId = userRepository.save(user).getId();
    }

    @AfterEach
    void cleanup() {
        postRepository.deleteAll();
        groupRepository.deleteAll();
        userRepository.deleteAll();
    }

    private Post post(PostType type, Long groupId, String visibility, boolean active, String content) {
        return postRepository.save(Post.builder()
                .userId(authorId).groupId(groupId).postType(type)
                .sportId(7L) // A21: a post with no sport is author-and-friends only, so these fixtures carry a sport
                .content(content).visibility(visibility).isActive(active).build());
    }

    private MvcResult preview(Object id) throws Exception {
        return mockMvc.perform(get("/api/share/posts/{postId}", id).with(anonymous()))
                .andExpect(status().isOk()).andReturn();
    }

    private String body(Object id) throws Exception {
        return preview(id).getResponse().getContentAsString();
    }

    @Test
    void aPublicPost_getsARealCard_withoutAToken() throws Exception {
        Post p = post(PostType.USER_FEED, null, "public", true, "Anyone for doubles at 7pm?");

        MvcResult result = preview(p.getId());
        String html = result.getResponse().getContentAsString();

        assertThat(result.getResponse().getContentType()).startsWith("text/html");
        assertThat(result.getResponse().getHeader("Cache-Control")).contains("public").contains("max-age=300");
        assertThat(result.getResponse().getHeader("X-Robots-Tag")).contains("noindex");
        assertThat(html).contains("<meta property=\"og:title\" content=\"Linh Tran on YourSport\">");
        assertThat(html).contains("<meta property=\"og:description\" content=\"Anyone for doubles at 7pm?\">");
        assertThat(html).contains("<meta property=\"og:url\" content=\"" + BASE + "/posts/" + p.getId() + "\">");
        assertThat(html).contains("<meta property=\"og:image\" content=\"" + BASE + "/earth.png\">");
        assertThat(html).contains("noindex");
    }

    @Test
    void theTextIsEscapedAndShortened() throws Exception {
        String longText = "\"><script>alert(1)</script> " + "x".repeat(400);
        Post p = post(PostType.USER_FEED, null, "public", true, longText);

        String html = body(p.getId());

        assertThat(html).doesNotContain("<script>");
        assertThat(html).contains("content=\"&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; xxx");
        assertThat(html).contains("…\">");
        assertThat(html).doesNotContain("x".repeat(250));
    }

    @Test
    void everyPostAStrangerMayNotRead_getsTheSameGenericCard_asAnUnknownId() throws Exception {
        Group group = groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName("G " + UUID.randomUUID()).createdBy(authorId).isPrivate(true).isActive(true).build());
        Group inactive = groupRepository.save(Group.builder().countryId(1L).regionId(1L)
                .groupName("G " + UUID.randomUUID()).createdBy(authorId).isPrivate(true).isActive(false).build());
        Long[] notShareable = {
                post(PostType.USER_FEED, null, "friends", true, "secret friends").getId(),
                post(PostType.USER_FEED, null, "private", true, "secret private").getId(),
                post(PostType.USER_FEED, null, "public", false, "secret deleted").getId(),
                post(PostType.GROUP_POST, group.getId(), "public", true, "secret group").getId(),
                post(PostType.GROUP_POST, inactive.getId(), "public", true, "secret inactive group").getId(),
                post(PostType.SESSION_POST, null, "public", true, "secret session").getId(),
                999_999_999L,
        };

        String unknown = body(123_456_789_012L);
        assertThat(unknown).contains("<meta property=\"og:title\" content=\"YourSport\">");
        for (Long id : notShareable) {
            assertThat(body(id)).isEqualTo(unknown);
        }
        assertThat(unknown).doesNotContain("secret").doesNotContain("Linh");
    }

    @Test
    void aNumberTooBigForAnId_isTheGenericCardToo() throws Exception {
        String generic = body(1L + 999_999_999L);
        assertThat(body("99999999999999999999999")).isEqualTo(generic);
    }

    @Test
    void aNonNumericId_isNotOnThePublicPath() throws Exception {
        mockMvc.perform(get("/api/share/posts/{postId}", "abc").with(anonymous()))
                .andExpect(status().isUnauthorized());
    }
}
