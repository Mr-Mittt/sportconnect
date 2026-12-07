package com.sportconnect.social.post.api.service;

import com.sportconnect.social.post.api.dto.CommentResponse;
import com.sportconnect.social.post.api.dto.CreateCommentRequest;
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.api.dto.SystemSessionCommentRequest;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface CommentService {

    /**
     * Gated by {@code post-impl}'s {@code PostGate} on the parent post (A14 —
     * {@code documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md}): {@code NotFoundException} if the
     * post is unavailable, {@code ForbiddenException} if it exists but isn't visible to
     * {@code userId}.
     */
    CommentResponse createComment(Long postId, UUID userId, CreateCommentRequest request);

    /** Same {@code PostGate} contract as {@link #createComment} — gates on the parent post, not the individual comments returned. */
    Page<CommentResponse> getPostComments(Long postId, UUID currentUserId, Pageable pageable);

    void deleteComment(Long commentId, UUID userId);

    /**
     * {@code NotFoundException} if the comment doesn't exist or is soft-deleted; then gated by
     * {@code PostGate} on the comment's parent post, same contract as {@link #createComment} —
     * closes a gap where a comment on a since-unavailable/invisible post was previously likeable
     * (A14).
     */
    void likeComment(Long commentId, UUID userId);

    /** Same two-step gate as {@link #likeComment} (comment availability, then parent-post {@code PostGate}). */
    void unlikeComment(Long commentId, UUID userId);

    /**
     * SESSION-10/A17 — bypasses {@code PostGate} entirely. Intended only for {@code
     * SessionServiceImpl} to call, after it has already done its own participant/group-member
     * authorization — a {@code SESSION_POST} is otherwise invisible via this module's own gate
     * (see {@code PostGate}'s {@code SESSION_POST} case), by design: the only way to reach a
     * session's comment thread is through {@code session-api}. Throws {@code NotFoundException}
     * if {@code postId} doesn't resolve to an active {@code SESSION_POST} — the {@code postType}
     * check (not just existence) matters here specifically because this method has no other way
     * to confirm {@code postId} is actually a session anchor and not some other post type the
     * caller has no business bypassing {@code PostGate} for.
     */
    CommentResponse createSessionComment(Long postId, UUID userId, CreateCommentRequest request);

    /** Same bypass contract as {@link #createSessionComment}. */
    Page<CommentResponse> getSessionPostComments(Long postId, UUID currentUserId, Pageable pageable);

    /**
     * Same bypass contract as {@link #createSessionComment}, plus one more check: {@code postId}
     * must be {@code commentId}'s actual parent post. Without this, a caller authorized against
     * one session's comment thread could like/unlike a comment on a *different* session's thread
     * (or, without the {@code SESSION_POST} type check alone, any other post's comment) just by
     * knowing/guessing its id — {@code SessionServiceImpl} passes its own resolved {@code
     * session.getPostId()}, never a client-supplied value, so this closes that gap. Throws {@code
     * NotFoundException} if the comment doesn't exist, isn't active, or doesn't belong to
     * {@code postId}.
     *
     * @return the id of the comment's author (SESSION-96), so the session side can tell them; never null
     */
    UUID likeSessionComment(Long postId, Long commentId, UUID userId);

    /** Same bypass contract as {@link #likeSessionComment}; returns the comment author's id. */
    UUID unlikeSessionComment(Long postId, Long commentId, UUID userId);

    /**
     * SESSION-21 — writes one server-generated system comment into a session's discussion thread,
     * bypassing {@code PostGate} on the same terms as {@link #createSessionComment} (same active +
     * {@code SESSION_POST} precheck, {@code NotFoundException} otherwise). Convenience wrapper over
     * {@link #createSystemSessionComments} for the single-session call sites ({@code joinSession},
     * {@code approveParticipant}, {@code leaveSession}).
     *
     * <p>{@code authorUserId} is the session's {@code createdBy}, not the participant the entry is
     * about — see {@link SystemSessionCommentRequest}. {@code content} is server-templated; it must
     * never carry caller-supplied text. SESSION-GL-63: {@code systemCode} and {@code systemParams} are stored next to it
     * so the client can show the entry in the user's language ({@code content} is the English fallback).
     */
    void createSystemSessionComment(Long postId, UUID authorUserId, String content, SystemCode systemCode,
                                    Map<String, String> systemParams);

    /**
     * Batch form of {@link #createSystemSessionComment} — validates every {@code postId} in one
     * query and inserts every row in one {@code saveAll}, so a caller writing an entry per session
     * across a whole batch ({@code SessionGenerationService.startOngoingSessions}, up to 200 per
     * pass) doesn't issue a query per session.
     *
     * <p>All-or-nothing: if any {@code postId} doesn't resolve to an active {@code SESSION_POST},
     * the call throws {@code NotFoundException} and nothing is written. An empty list is a no-op.
     */
    void createSystemSessionComments(List<SystemSessionCommentRequest> requests);
}
