package com.sportconnect.media.service

import com.sportconnect.media.api.model.MediaPurpose
import com.sportconnect.media.api.model.MediaVariant
import com.sportconnect.media.config.MediaProperties
import spock.lang.Specification

import javax.imageio.ImageIO
import java.awt.Color
import java.awt.image.BufferedImage
import java.nio.charset.StandardCharsets

/** MEDIA-1: the bytes of an upload become WebP variants, or are refused. Uses the real ImageIO readers and the real WebP codec. */
class MediaImageProcessorSpec extends Specification {

    def properties = new MediaProperties()
    def processor = new MediaImageProcessor(properties)

    static byte[] encode(BufferedImage image, String format) {
        def out = new ByteArrayOutputStream()
        assert ImageIO.write(image, format, out)
        out.toByteArray()
    }

    static BufferedImage picture(int w, int h, int type = BufferedImage.TYPE_INT_RGB) {
        def image = new BufferedImage(w, h, type)
        def g = image.createGraphics()
        g.setPaint(new java.awt.GradientPaint(0, 0, Color.RED, w, h, Color.BLUE))
        g.fillRect(0, 0, w, h)
        g.dispose()
        image
    }

    static BufferedImage readWebp(byte[] bytes) {
        ImageIO.read(new ByteArrayInputStream(bytes))
    }

    def "a JPEG becomes a FULL and a THUMB variant in WebP, shrunk to fit the avatar sizes"() {
        when:
        def result = processor.process(encode(picture(1200, 900), 'jpeg'), MediaPurpose.USER_AVATAR)

        then: 'the longest side fits 256 and 96, the ratio is kept'
        result.width() == 256
        result.height() == 192
        def full = readWebp(result.variants()[MediaVariant.FULL])
        def thumb = readWebp(result.variants()[MediaVariant.THUMB])
        full.width == 256 && full.height == 192
        thumb.width == 96 && thumb.height == 72
        and: 'a real WebP file'
        new String(result.variants()[MediaVariant.FULL], 0, 4, StandardCharsets.US_ASCII) == 'RIFF'
        new String(result.variants()[MediaVariant.FULL], 8, 4, StandardCharsets.US_ASCII) == 'WEBP'
    }

    def "a cover uses the cover sizes"() {
        when:
        def result = processor.process(encode(picture(3000, 1000), 'png'), MediaPurpose.GROUP_COVER)

        then:
        result.width() == 1200
        result.height() == 400
        readWebp(result.variants()[MediaVariant.FULL]).width == 1200
        def thumb = readWebp(result.variants()[MediaVariant.THUMB])
        thumb.width == 480 && thumb.height == 160
    }

    def "a fund QR keeps its whole picture: longest side 800 and 240, ratio kept, nothing cropped"() {
        when:
        def wide = processor.process(encode(picture(2000, 1000), 'png'), MediaPurpose.GROUP_FUND_QR)
        def tall = processor.process(encode(picture(900, 1800), 'jpeg'), MediaPurpose.GROUP_FUND_QR)

        then:
        wide.width() == 800 && wide.height() == 400
        def wideThumb = readWebp(wide.variants()[MediaVariant.THUMB])
        wideThumb.width == 240 && wideThumb.height == 120
        tall.width() == 400 && tall.height() == 800
        def tallFull = readWebp(tall.variants()[MediaVariant.FULL])
        tallFull.width == 400 && tallFull.height == 800
        readWebp(tall.variants()[MediaVariant.THUMB]).height == 240
    }

    def "a fund QR smaller than 800 is never enlarged"() {
        when:
        def result = processor.process(encode(picture(300, 300), 'png'), MediaPurpose.GROUP_FUND_QR)

        then:
        result.width() == 300 && result.height() == 300
        readWebp(result.variants()[MediaVariant.THUMB]).width == 240
    }

    def "a post picture keeps its whole picture: longest side 1280 (HD) and 480, ratio kept, nothing cropped"() {
        when:
        def wide = processor.process(encode(picture(3000, 2000), 'jpeg'), MediaPurpose.POST_PUBLIC)
        def tall = processor.process(encode(picture(1500, 3000), 'png'), MediaPurpose.POST_PRIVATE)

        then:
        wide.width() == 1280 && wide.height() == 853
        def wideThumb = readWebp(wide.variants()[MediaVariant.THUMB])
        wideThumb.width == 480 && wideThumb.height == 320
        tall.width() == 640 && tall.height() == 1280
        def tallThumb = readWebp(tall.variants()[MediaVariant.THUMB])
        tallThumb.width == 240 && tallThumb.height == 480
    }

    def "a post picture smaller than HD is never enlarged"() {
        when:
        def result = processor.process(encode(picture(800, 600), 'jpeg'), MediaPurpose.POST_PUBLIC)

        then:
        result.width() == 800 && result.height() == 600
        def thumb = readWebp(result.variants()[MediaVariant.THUMB])
        thumb.width == 480 && thumb.height == 360
    }

    def "a picture smaller than a variant is never enlarged"() {
        when:
        def result = processor.process(encode(picture(60, 40), 'png'), MediaPurpose.USER_AVATAR)

        then:
        result.width() == 60 && result.height() == 40
        readWebp(result.variants()[MediaVariant.THUMB]).width == 60
    }

    def "a PNG with transparency keeps its alpha channel"() {
        given:
        def argb = new BufferedImage(200, 200, BufferedImage.TYPE_INT_ARGB)
        argb.setRGB(10, 10, new Color(255, 0, 0, 0).getRGB())

        when:
        def result = processor.process(encode(argb, 'png'), MediaPurpose.USER_AVATAR)

        then:
        readWebp(result.variants()[MediaVariant.FULL]).colorModel.hasAlpha()
    }

    def "everything but the pixels is dropped: EXIF with a GPS-like payload does not survive"() {
        given: 'a JPEG with an APP1 Exif segment holding a marker string right after the SOI'
        def jpeg = encode(picture(300, 300), 'jpeg')
        def payload = ('Exif\u0000\u0000GPS-LATITUDE-10.77-LONGITUDE-106.70').getBytes(StandardCharsets.ISO_8859_1)
        def segment = new ByteArrayOutputStream()
        segment.write(0xFF); segment.write(0xE1)
        segment.write((payload.length + 2) >> 8); segment.write((payload.length + 2) & 0xFF)
        segment.write(payload)
        def withExif = new ByteArrayOutputStream()
        withExif.write(jpeg, 0, 2)
        withExif.write(segment.toByteArray())
        withExif.write(jpeg, 2, jpeg.length - 2)
        assert new String(withExif.toByteArray(), StandardCharsets.ISO_8859_1).contains('GPS-LATITUDE')

        when:
        def result = processor.process(withExif.toByteArray(), MediaPurpose.USER_AVATAR)

        then:
        result.variants().values().every { !new String(it, StandardCharsets.ISO_8859_1).contains('GPS-LATITUDE') }
    }

    def "bytes that are not a picture are refused"() {
        when:
        processor.process('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'.getBytes(StandardCharsets.UTF_8),
                MediaPurpose.USER_AVATAR)

        then:
        def e = thrown(MediaImageException)
        e.reason() in ['UNREADABLE', 'FORMAT']
    }

    def "a GIF is a picture format we do not accept"() {
        when:
        processor.process(encode(picture(50, 50), 'gif'), MediaPurpose.USER_AVATAR)

        then:
        thrown(MediaImageException)
    }

    def "an empty or truncated file is refused"() {
        when:
        processor.process(bytes, MediaPurpose.USER_AVATAR)

        then:
        thrown(MediaImageException)

        where:
        bytes << [new byte[0], Arrays.copyOf(encode(picture(100, 100), 'jpeg'), 40)]
    }

    def "a picture over the dimension limit is refused from its header, before decoding"() {
        given: 'a PNG whose header declares 4001 x 10: small on disk, over the 4000 pixel edge limit'
        def tooWide = encode(picture(4001, 10), 'png')

        when:
        processor.process(tooWide, MediaPurpose.USER_AVATAR)

        then:
        def e = thrown(MediaImageException)
        e.reason() == 'DIMENSIONS'
    }

    def "a picture over the pixel budget is refused even when each side is allowed"() {
        given: 'a mutable limit: 3000 x 3000 = 9 million pixels, budget lowered to 8 million'
        properties.maxPixels = 8_000_000L
        def big = encode(picture(3000, 3000, BufferedImage.TYPE_BYTE_GRAY), 'png')

        when:
        processor.process(big, MediaPurpose.USER_AVATAR)

        then:
        def e = thrown(MediaImageException)
        e.reason() == 'DIMENSIONS'
    }

    def "a gray PNG is accepted (every writer needs an RGB type, the processor converts)"() {
        when:
        def result = processor.process(encode(picture(100, 100, BufferedImage.TYPE_BYTE_GRAY), 'png'), MediaPurpose.USER_AVATAR)

        then:
        result.width() == 100
    }
}
