package com.sportconnect.media.service

import com.sportconnect.media.api.model.MediaPurpose
import spock.lang.Specification

/** MEDIA-1: the owner's rule, written out so the enum cannot drift: user pictures are public, every group picture is private. */
class MediaPurposeSpec extends Specification {

    def "which purposes live in the public bucket and which shape each has"() {
        expect:
        purpose.isPublicBucket() == publicBucket
        purpose.getShape() == shape
        purpose.isAvatar() == (shape == MediaPurpose.Shape.AVATAR)
        purpose.isFit() == (shape == MediaPurpose.Shape.FIT)
        purpose.isPost() == (shape == MediaPurpose.Shape.POST)

        where:
        purpose                     | publicBucket | shape
        MediaPurpose.USER_AVATAR    | true         | MediaPurpose.Shape.AVATAR
        MediaPurpose.USER_COVER     | true         | MediaPurpose.Shape.COVER
        MediaPurpose.GROUP_AVATAR   | false        | MediaPurpose.Shape.AVATAR
        MediaPurpose.GROUP_COVER    | false        | MediaPurpose.Shape.COVER
        MediaPurpose.GROUP_FUND_QR  | false        | MediaPurpose.Shape.FIT
        MediaPurpose.POST_PUBLIC    | true         | MediaPurpose.Shape.POST
        MediaPurpose.POST_PRIVATE   | false        | MediaPurpose.Shape.POST
    }

    def "every purpose is covered here, so a new one must state its bucket"() {
        expect:
        MediaPurpose.values().length == 7
    }
}
