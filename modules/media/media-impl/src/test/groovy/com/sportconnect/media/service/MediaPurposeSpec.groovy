package com.sportconnect.media.service

import com.sportconnect.media.api.model.MediaPurpose
import spock.lang.Specification

/** MEDIA-1: the owner's rule, written out so the enum cannot drift: user pictures are public, every group picture is private. */
class MediaPurposeSpec extends Specification {

    def "which purposes live in the public bucket and which are avatars"() {
        expect:
        purpose.isPublicBucket() == publicBucket
        purpose.isAvatar() == avatar

        where:
        purpose                   | publicBucket | avatar
        MediaPurpose.USER_AVATAR  | true         | true
        MediaPurpose.USER_COVER   | true         | false
        MediaPurpose.GROUP_AVATAR | false        | true
        MediaPurpose.GROUP_COVER  | false        | false
    }

    def "every purpose is covered here, so a new one must state its bucket"() {
        expect:
        MediaPurpose.values().length == 4
    }
}
