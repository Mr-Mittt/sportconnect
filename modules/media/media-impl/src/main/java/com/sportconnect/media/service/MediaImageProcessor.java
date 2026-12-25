package com.sportconnect.media.service;

import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaVariant;
import com.sportconnect.media.config.MediaProperties;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.EnumMap;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import org.springframework.stereotype.Component;

/**
 * Turns an uploaded file into the stored variants (MEDIA-1). This is the only place that proves the bytes are a picture: the browser
 * PUTs straight to the store, so nothing the client did to the file can be trusted.
 *
 * <p>Order matters. The format and the dimensions are read from the file's header first, and a file over the limits is refused
 * before a single pixel is decoded (a small file can declare a huge image). Then the picture is decoded, shrunk to each variant and
 * written out as WebP. Writing a new file from the decoded pixels drops everything else the upload carried (EXIF with GPS, comments,
 * trailing data). A picture is only ever shrunk to fit, never enlarged. ImageIO ignores the EXIF orientation flag; the client's
 * canvas resize already bakes the orientation in.
 */
@Component
public class MediaImageProcessor {

    /** What a reader may call itself; anything else (gif, bmp, tiff, svg ...) is refused. */
    private static final Set<String> FORMATS = Set.of("jpeg", "png", "webp");

    static {
        // The server's root file system is read-only: never let ImageIO spill to a cache file.
        ImageIO.setUseCache(false);
    }

    private final MediaProperties properties;

    public MediaImageProcessor(MediaProperties properties) {
        this.properties = properties;
    }

    /** The finished variants and the pixel size of the {@code FULL} one. */
    public record Processed(int width, int height, Map<MediaVariant, byte[]> variants) {
    }

    /** @throws MediaImageException when the bytes are not an acceptable picture */
    public Processed process(byte[] bytes, MediaPurpose purpose) {
        BufferedImage source = decode(bytes);
        MediaProperties.Variants sizes = properties.getVariants();
        int fullEdge = switch (purpose.getShape()) {
            case AVATAR -> sizes.getAvatarFull();
            case COVER -> sizes.getCoverFull();
            case FIT -> sizes.getQrFull();
            case POST -> sizes.getPostFull();
        };
        int thumbEdge = switch (purpose.getShape()) {
            case AVATAR -> sizes.getAvatarThumb();
            case COVER -> sizes.getCoverThumb();
            case FIT -> sizes.getQrThumb();
            case POST -> sizes.getPostThumb();
        };
        BufferedImage full = fit(source, fullEdge);
        BufferedImage thumb = fit(full, thumbEdge);
        Map<MediaVariant, byte[]> variants = new EnumMap<>(MediaVariant.class);
        variants.put(MediaVariant.FULL, encodeWebp(full));
        variants.put(MediaVariant.THUMB, encodeWebp(thumb));
        return new Processed(full.getWidth(), full.getHeight(), variants);
    }

    private BufferedImage decode(byte[] bytes) {
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            if (input == null) {
                throw new MediaImageException("UNREADABLE", "The file cannot be read as an image");
            }
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            while (readers.hasNext()) {
                ImageReader reader = readers.next();
                String format = reader.getFormatName() == null ? "" : reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!FORMATS.contains(format)) {
                    reader.dispose();
                    continue;
                }
                try {
                    reader.setInput(input, true, true);
                    int width = reader.getWidth(0);
                    int height = reader.getHeight(0);
                    if (width <= 0 || height <= 0 || width > properties.getMaxEdgePixels() || height > properties.getMaxEdgePixels()
                            || (long) width * height > properties.getMaxPixels()) {
                        throw new MediaImageException("DIMENSIONS", "The picture is " + width + "x" + height
                                + " pixels, over the limit");
                    }
                    return reader.read(0);
                } finally {
                    reader.dispose();
                }
            }
            throw new MediaImageException("FORMAT", "Only JPEG, PNG and WebP pictures are accepted");
        } catch (MediaImageException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            throw new MediaImageException("UNREADABLE", "The file is not a valid picture", e);
        }
    }

    /** The picture scaled down (never up) so its longest side is at most {@code maxEdge}; in steps of half for quality. */
    static BufferedImage fit(BufferedImage source, int maxEdge) {
        int longest = Math.max(source.getWidth(), source.getHeight());
        BufferedImage current = source.getType() == BufferedImage.TYPE_INT_ARGB || source.getType() == BufferedImage.TYPE_INT_RGB
                ? source : copyOf(source);
        if (longest <= maxEdge) {
            return current;
        }
        double scale = (double) maxEdge / longest;
        int targetWidth = Math.max(1, (int) Math.round(source.getWidth() * scale));
        int targetHeight = Math.max(1, (int) Math.round(source.getHeight() * scale));
        int width = current.getWidth();
        int height = current.getHeight();
        while (width > targetWidth || height > targetHeight) {
            width = Math.max(targetWidth, width / 2);
            height = Math.max(targetHeight, height / 2);
            current = resize(current, width, height);
        }
        return current;
    }

    private static BufferedImage resize(BufferedImage source, int width, int height) {
        BufferedImage target = new BufferedImage(width, height, source.getColorModel().hasAlpha()
                ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        var graphics = target.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            graphics.drawImage(source, 0, 0, width, height, null);
        } finally {
            graphics.dispose();
        }
        return target;
    }

    /** The same pixels in a type every writer accepts (an indexed or gray PNG, for one, is not). */
    private static BufferedImage copyOf(BufferedImage source) {
        return resize(source, source.getWidth(), source.getHeight());
    }

    private byte[] encodeWebp(BufferedImage image) {
        Iterator<ImageWriter> writers = ImageIO.getImageWritersByMIMEType("image/webp");
        if (!writers.hasNext()) {
            throw new IllegalStateException("No WebP writer is registered: is webp-imageio on the classpath?");
        }
        ImageWriter writer = writers.next();
        try (ByteArrayOutputStream out = new ByteArrayOutputStream(); ImageOutputStream stream = ImageIO.createImageOutputStream(out)) {
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionType("Lossy");
            param.setCompressionQuality(properties.getWebpQuality());
            writer.setOutput(stream);
            writer.write(null, new IIOImage(image, null, null), param);
            stream.flush();
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Could not encode the WebP variant", e);
        } finally {
            writer.dispose();
        }
    }
}
