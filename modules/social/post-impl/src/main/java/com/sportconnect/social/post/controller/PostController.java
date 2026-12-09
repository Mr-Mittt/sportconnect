package com.sportconnect.social.post.controller;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.common.dto.CursorPage;
import com.sportconnect.social.post.api.dto.CommentResponse;
import com.sportconnect.social.post.api.dto.CreateCommentRequest;
import com.sportconnect.social.post.api.dto.CreatePostRequest;
import com.sportconnect.social.post.api.dto.PostResponse;
import com.sportconnect.social.post.api.dto.UpdateBroadcastEndTimeRequest;
import com.sportconnect.social.post.api.service.CommentService;
import com.sportconnect.social.post.api.service.PostService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/posts")
@RequiredArgsConstructor
@Tag(name = "Posts", description = "Post CRUD, personalized feed, group broadcasts, likes, and comments.")
public class PostController {

    private final PostService postService;
    private final CommentService commentService;

    @Operation(summary = "Create a post", description = "USER_FEED, GROUP_POST, or GROUP_BROADCAST depending on postType/groupId — see request schema. GROUP_BROADCAST is owner/admin-only and limited to one active broadcast per group. A group post's sport is the group's (B28): the request's sportId is ignored for GROUP_POST and GROUP_BROADCAST.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "201", description = "Post created"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed, invalid postType/groupId combination, or broadcast end time not in the future (POST_TYPE_NOT_CREATABLE, POST_GROUP_NOT_ALLOWED, POST_GROUP_ID_REQUIRED, POST_BROADCAST_END_TIME_PAST); 400 also POST_SPORT_PROFILE_REQUIRED (the sport needs the author's active profile) and POST_TARGET_NOT_ALLOWED (a country/region target only on a public USER_FEED post with a sport), plus the reference codes REGION_COUNTRY_REQUIRED, COUNTRY_UNKNOWN, REGION_UNKNOWN; 403 POST_GROUP_MEMBER_REQUIRED or POST_BROADCAST_ADMIN_REQUIRED; 409 POST_BROADCAST_ALREADY_ACTIVE"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @PostMapping
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<PostResponse>> createPost(
            @AuthenticationPrincipal String userIdStr,
            @Valid @RequestBody CreatePostRequest request) {
        PostResponse response = postService.createPost(UUID.fromString(userIdStr), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Post created successfully", response));
    }

    @Operation(summary = "Get a post by id",
            description = "B11: public, no token needed. A signed-out caller reads only a public USER_FEED post (the shared link); coordinates are null and isLikedByCurrentUser false for them. Any other post is 403 POST_FORBIDDEN, as for a signed-in stranger.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Post found"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not visible to the caller (POST_FORBIDDEN), including a signed-out caller on a post that is not public"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Post not found")
    })
    @GetMapping("/{postId}")
    public ResponseEntity<ApiResponse<PostResponse>> getPost(
            @PathVariable Long postId,
            Authentication authentication) {
        PostResponse response = postService.getPostById(postId, SecurityUtils.extractUserId(authentication));
        return ResponseEntity.ok(ApiResponse.success("Post retrieved successfully", response));
    }

    @Operation(summary = "List the caller's own posts, newest created first, by id cursor",
            description = "USER_FEED posts of the caller. Same cursor as the home feed: none is the newest `size`; `topId` and `bottomId` (sent together) bring the posts newer than `topId` first, then older than `bottomId`.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "The caller's posts"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "POST_FEED_CURSOR_INVALID: only one marker, or topId below bottomId"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/mine")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<CursorPage<PostResponse>>> getMyPosts(
            @AuthenticationPrincipal String userIdStr,
            @RequestParam(required = false) Long topId,
            @RequestParam(required = false) Long bottomId,
            @RequestParam(defaultValue = "20") int size) {
        CursorPage<PostResponse> response = postService.getMyPosts(UUID.fromString(userIdStr), topId, bottomId, size);
        return ResponseEntity.ok(ApiResponse.success("User posts retrieved successfully", response));
    }

    @Operation(summary = "Get the caller's home feed, newest created first, by id cursor",
            description = "Own posts + friends' public/friends USER_FEED posts + GROUP_POSTs from sport-matched groups, "
                    + "ordered by creation (id). No cursor: the newest `size`. With `topId` and `bottomId` (the largest and "
                    + "smallest ids the client holds, sent together): the posts newer than `topId` first (those closest to it), "
                    + "then older than `bottomId`. `sportId` keeps posts of that sport and posts with no sport. "
                    + "`countryId` adds the public, sport-tagged posts aimed at that country (and, with `regionId`, at that region); "
                    + "`regionId` alone adds the posts aimed at that region; with neither there are no community posts. The response carries the markers to send next.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Feed page"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "POST_FEED_CURSOR_INVALID: only one marker, or topId below bottomId"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/feed")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<CursorPage<PostResponse>>> getPersonalizedFeed(
            @AuthenticationPrincipal String userIdStr,
            @RequestParam(required = false) Long topId,
            @RequestParam(required = false) Long bottomId,
            @RequestParam(required = false) Long sportId,
            @RequestParam(required = false) Long countryId,
            @RequestParam(required = false) Long regionId,
            @RequestParam(defaultValue = "20") int size) {
        CursorPage<PostResponse> response = postService.getPersonalizedFeed(
                UUID.fromString(userIdStr), topId, bottomId, sportId, countryId, regionId, size);
        return ResponseEntity.ok(ApiResponse.success("Feed retrieved successfully", response));
    }

    @Operation(summary = "List active broadcasts for the caller's sport-matched groups")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Active broadcasts (possibly empty)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/broadcast")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Page<PostResponse>>> getActiveBroadcasts(
            @AuthenticationPrincipal String userIdStr,
            @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        Page<PostResponse> response = postService.getActiveBroadcasts(UUID.fromString(userIdStr), pageable);
        return ResponseEntity.ok(ApiResponse.success("Active broadcasts retrieved successfully", response));
    }

    @Operation(summary = "List a group's posts, newest created first, by id cursor", description = "Membership-gated — the caller must belong to the group. Same cursor as the home feed.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Group posts"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "POST_FEED_CURSOR_INVALID: only one marker, or topId below bottomId"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not a member of this group")
    })
    @GetMapping("/group/{groupId}")
    public ResponseEntity<ApiResponse<CursorPage<PostResponse>>> getGroupPosts(
            @PathVariable Long groupId,
            Authentication authentication,
            @RequestParam(required = false) Long topId,
            @RequestParam(required = false) Long bottomId,
            @RequestParam(defaultValue = "20") int size) {
        CursorPage<PostResponse> response = postService.getGroupPosts(groupId, SecurityUtils.extractUserId(authentication), topId, bottomId, size);
        return ResponseEntity.ok(ApiResponse.success("Group posts retrieved successfully", response));
    }

    @Operation(summary = "Update a post", description = "Ownership-gated — the caller must own the post (a non-owner gets 400, not 403 — see the actual service check).")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Post updated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed, or the post type cannot be edited (POST_TYPE_NOT_EDITABLE); 403 POST_EDIT_FORBIDDEN when not the owner"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Post not found")
    })
    @PutMapping("/{postId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<PostResponse>> updatePost(
            @PathVariable Long postId,
            @AuthenticationPrincipal String userIdStr,
            @Valid @RequestBody CreatePostRequest request) {
        PostResponse response = postService.updatePost(postId, UUID.fromString(userIdStr), request);
        return ResponseEntity.ok(ApiResponse.success("Post updated successfully", response));
    }

    @Operation(summary = "Extend or change a broadcast's end time", description = "GROUP_BROADCAST only, owner/admin only.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "End time updated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed, post isn't a GROUP_BROADCAST, or end time not in the future (POST_NOT_BROADCAST, POST_BROADCAST_END_TIME_PAST); 403 POST_BROADCAST_ADMIN_REQUIRED when not owner/admin"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Post not found")
    })
    @PatchMapping("/{postId}/broadcast-end-time")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<PostResponse>> updateBroadcastEndTime(
            @PathVariable Long postId,
            @AuthenticationPrincipal String userIdStr,
            @Valid @RequestBody UpdateBroadcastEndTimeRequest request) {
        PostResponse response = postService.updateBroadcastEndTime(
                postId, UUID.fromString(userIdStr), request.getBroadcastEndTime());
        return ResponseEntity.ok(ApiResponse.success("Broadcast end time updated successfully", response));
    }

    @Operation(summary = "Delete a post", description = "Owner, or group owner/admin for GROUP_POST/GROUP_BROADCAST (a disallowed caller gets 400, not 403 — see the actual service check). Soft delete.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Post deleted"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "The post type cannot be deleted (POST_TYPE_NOT_DELETABLE); 403 POST_DELETE_FORBIDDEN when not allowed"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Post not found")
    })
    @DeleteMapping("/{postId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> deletePost(
            @PathVariable Long postId,
            @AuthenticationPrincipal String userIdStr) {
        postService.deletePost(postId, UUID.fromString(userIdStr));
        return ResponseEntity.ok(ApiResponse.success("Post deleted successfully", null));
    }

    @Operation(summary = "Like a post")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Liked"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Already liked (POST_ALREADY_LIKED); 403 POST_FORBIDDEN, 404 POST_NOT_FOUND"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @PostMapping("/{postId}/like")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> likePost(
            @PathVariable Long postId,
            @AuthenticationPrincipal String userIdStr) {
        postService.likePost(postId, UUID.fromString(userIdStr));
        return ResponseEntity.ok(ApiResponse.success("Post liked successfully", null));
    }

    @Operation(summary = "Unlike a post")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Unliked"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Not currently liked (POST_NOT_LIKED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @DeleteMapping("/{postId}/like")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> unlikePost(
            @PathVariable Long postId,
            @AuthenticationPrincipal String userIdStr) {
        postService.unlikePost(postId, UUID.fromString(userIdStr));
        return ResponseEntity.ok(ApiResponse.success("Post unliked successfully", null));
    }

    @Operation(summary = "Comment on a post", description = "One level of nesting via parentCommentId (a reply to a reply is not rejected server-side, per A4).")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "201", description = "Comment created"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Validation failed"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Post not found, or parentCommentId doesn't exist")
    })
    @PostMapping("/{postId}/comments")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<CommentResponse>> createComment(
            @PathVariable Long postId,
            @AuthenticationPrincipal String userIdStr,
            @Valid @RequestBody CreateCommentRequest request) {
        CommentResponse response = commentService.createComment(postId, UUID.fromString(userIdStr), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Comment created successfully", response));
    }

    @Operation(summary = "List a post's root-level comments (paginated)", description = "B11: public, no token needed, under the same rule as the post itself. A signed-out caller gets only the newest 10 root comments and an empty page for any page after the first (the total is real); a signed-in caller's page size is at most 50. A soft-deleted post's comments 404 rather than being returned.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Comments page"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "The post is not visible to the caller (POST_FORBIDDEN)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Post not found or not active")
    })
    @GetMapping("/{postId}/comments")
    public ResponseEntity<ApiResponse<Page<CommentResponse>>> getPostComments(
            @PathVariable Long postId,
            Authentication authentication,
            @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        Page<CommentResponse> response = commentService.getPostComments(postId, SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success("Comments retrieved successfully", response));
    }

    @Operation(summary = "Delete a comment", description = "Ownership-gated (400, not 403, for a non-owner — see the actual service check). Soft delete.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Comment deleted"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Not the comment owner (COMMENT_DELETE_FORBIDDEN); 400 COMMENT_SYSTEM_READONLY for a system comment"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Comment not found")
    })
    @DeleteMapping("/comments/{commentId}")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> deleteComment(
            @PathVariable Long commentId,
            @AuthenticationPrincipal String userIdStr) {
        commentService.deleteComment(commentId, UUID.fromString(userIdStr));
        return ResponseEntity.ok(ApiResponse.success("Comment deleted successfully", null));
    }

    @Operation(summary = "Like a comment")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Liked"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Already liked (COMMENT_ALREADY_LIKED); 400 COMMENT_SYSTEM_READONLY for a system comment, 404 COMMENT_NOT_FOUND"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @PostMapping("/comments/{commentId}/like")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> likeComment(
            @PathVariable Long commentId,
            @AuthenticationPrincipal String userIdStr) {
        commentService.likeComment(commentId, UUID.fromString(userIdStr));
        return ResponseEntity.ok(ApiResponse.success("Comment liked successfully", null));
    }

    @Operation(summary = "Unlike a comment")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Unliked"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "409", description = "Not currently liked (COMMENT_NOT_LIKED)"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @DeleteMapping("/comments/{commentId}/like")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<Void>> unlikeComment(
            @PathVariable Long commentId,
            @AuthenticationPrincipal String userIdStr) {
        commentService.unlikeComment(commentId, UUID.fromString(userIdStr));
        return ResponseEntity.ok(ApiResponse.success("Comment unliked successfully", null));
    }

    @Operation(summary = "List posts tagged with a hashtag (paginated)", security = {},
            description = "Public USER_FEED posts plus GROUP_POSTs from groups the caller belongs to (if authenticated).")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Posts page (possibly empty)")
    })
    @GetMapping("/hashtag/{tag}")
    public ResponseEntity<ApiResponse<Page<PostResponse>>> getPostsByHashtag(
            @PathVariable String tag,
            Authentication authentication,
            @PageableDefault(size = 20) Pageable pageable) {
        Page<PostResponse> response = postService.getPostsByHashtag(tag, SecurityUtils.extractUserId(authentication), pageable);
        return ResponseEntity.ok(ApiResponse.success("Posts retrieved successfully", response));
    }
}
