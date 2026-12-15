package com.sportconnect.group.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.group.api.dto.GroupPicture;
import com.sportconnect.group.entity.Group;
import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.service.MediaService;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * B35: everything {@code group-impl} does with a group's avatar and cover pictures, so {@code GroupServiceImpl} (already very long) only
 * calls it. Every group picture lives in the private bucket, so a URL is signed and expires: the group row keeps only the media id and
 * every read resolves the URL, one batch call per page.
 */
@Component
public class GroupPictures {

    private final MediaService mediaService;

    public GroupPictures(MediaService mediaService) {
        this.mediaService = mediaService;
    }

    /**
     * One {@code MediaService.getUrls} call for the pictures of every given group (none when no group has one). Resolve a whole page here
     * and read each group's URL from the returned map with {@link #avatarUrl} and {@link #coverUrl}; never call per group.
     */
    public Map<UUID, String> urlsFor(Collection<Group> groups) {
        Set<UUID> ids = new HashSet<>();
        for (Group group : groups) {
            if (group.getAvatarMediaId() != null) {
                ids.add(group.getAvatarMediaId());
            }
            if (group.getCoverMediaId() != null) {
                ids.add(group.getCoverMediaId());
            }
        }
        return urlsForIds(ids);
    }

    /** One {@code getUrls} call for the given media ids; null ids are skipped and an empty set makes no call. */
    public Map<UUID, String> urlsForIds(Collection<UUID> mediaIds) {
        Set<UUID> ids = new HashSet<>();
        for (UUID id : mediaIds) {
            if (id != null) {
                ids.add(id);
            }
        }
        return ids.isEmpty() ? Map.of() : mediaService.getUrls(ids);
    }

    /** The avatar a reader gets: the signed URL of the uploaded picture, else the legacy string (null when the group has neither). */
    public String avatarUrl(Group group, Map<UUID, String> urls) {
        return effectiveUrl(group.getAvatarMediaId(), group.getAvatarUrl(), urls);
    }

    /** The cover a reader gets, same rule as {@link #avatarUrl}. */
    public String coverUrl(Group group, Map<UUID, String> urls) {
        return effectiveUrl(group.getCoverMediaId(), group.getCoverUrl(), urls);
    }

    /** A picture id and its legacy string to the URL a reader gets (also for a projection row that is not a {@link Group}). */
    public static String effectiveUrl(UUID mediaId, String legacyUrl, Map<UUID, String> urls) {
        if (mediaId != null) {
            String url = urls.get(mediaId);
            if (url != null) {
                return url;
            }
        }
        return legacyUrl;
    }

    /**
     * A raw {@code avatarUrl} / {@code coverUrl} on a create or update is accepted only when it equals the stored legacy string (a blank
     * stored value equals ""), so an old client that echoes it back keeps working; any other value is refused, because a picture is set
     * by uploading it. The check never changes the stored value.
     */
    public void requireRawUrlUnchanged(String rawUrl, String storedLegacyUrl) {
        if (rawUrl != null && !Objects.toString(storedLegacyUrl, "").equals(rawUrl)) {
            throw new BadRequestException("MEDIA_RAW_URL_NOT_ALLOWED",
                    "A picture is set by uploading it, not by sending a URL", null);
        }
    }

    /**
     * Attaches a confirmed picture to the group. The same id again is nothing to do (claiming it would fail as already used). Otherwise
     * the id is claimed for the caller (their own, confirmed, unused, for this purpose), the previous uploaded picture of that field is
     * released, the id is stored and the legacy URL string is cleared. {@code claim} and {@code release} join the caller's transaction,
     * so a failure after this call undoes both.
     */
    public void set(Group group, GroupPicture picture, UUID mediaId, UUID callerId) {
        UUID previous = mediaIdOf(group, picture);
        if (mediaId.equals(previous)) {
            return;
        }
        mediaService.claim(mediaId, callerId, purposeOf(picture));
        releaseIfUploaded(previous);
        store(group, picture, mediaId);
    }

    /** Removes the picture: releases the uploaded one (if any) and clears the id and the legacy URL string. */
    public void remove(Group group, GroupPicture picture) {
        releaseIfUploaded(mediaIdOf(group, picture));
        store(group, picture, null);
    }

    private void releaseIfUploaded(UUID previousMediaId) {
        if (previousMediaId != null) {
            mediaService.release(previousMediaId);
        }
    }

    private static UUID mediaIdOf(Group group, GroupPicture picture) {
        return picture == GroupPicture.AVATAR ? group.getAvatarMediaId() : group.getCoverMediaId();
    }

    private static MediaPurpose purposeOf(GroupPicture picture) {
        return picture == GroupPicture.AVATAR ? MediaPurpose.GROUP_AVATAR : MediaPurpose.GROUP_COVER;
    }

    private static void store(Group group, GroupPicture picture, UUID mediaId) {
        if (picture == GroupPicture.AVATAR) {
            group.setAvatarMediaId(mediaId);
            group.setAvatarUrl(null);
        } else {
            group.setCoverMediaId(mediaId);
            group.setCoverUrl(null);
        }
    }
}
