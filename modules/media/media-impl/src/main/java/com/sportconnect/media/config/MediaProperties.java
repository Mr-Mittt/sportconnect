package com.sportconnect.media.config;

import java.time.Duration;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * {@code app.media.*} (MEDIA-1). The defaults in {@code application.yml} point at the dev MinIO of
 * {@code infra/docker-compose.dev.yml}; {@code application-prod.yml} requires the real Cloudflare R2 values with no defaults.
 */
@Component
@ConfigurationProperties(prefix = "app.media")
@Getter
@Setter
public class MediaProperties {

    /** S3 API endpoint: {@code https://<account>.r2.cloudflarestorage.com} in production, {@code http://localhost:9000} in dev. */
    private String endpoint = "http://localhost:9000";
    /** {@code auto} for R2; MinIO accepts any region name. */
    private String region = "us-east-1";
    private String accessKeyId = "minioadmin";
    private String secretAccessKey = "minioadmin";
    /** Holds the variants of user pictures; served unsigned through {@link #publicBaseUrl}. */
    private String publicBucket = "sc-media-public";
    /** Holds every raw upload ({@code incoming/}) and every group picture; read only through a signed URL. */
    private String privateBucket = "sc-media-private";
    /** {@code https://cdn.yoursport.vn} in production; the public bucket's path on the dev MinIO. */
    private String publicBaseUrl = "http://localhost:9000/sc-media-public";

    /** The largest file an upload URL is issued for. */
    private long maxBytes = 5L * 1024 * 1024;
    /** Longest side and total pixels accepted at confirm, read from the header before anything is decoded. */
    private int maxEdgePixels = 4000;
    private long maxPixels = 12_000_000L;
    /** WebP quality, 0 to 1. */
    private float webpQuality = 0.8f;
    /** How long an upload URL works. */
    private Duration uploadUrlTtl = Duration.ofMinutes(10);
    /** Confirms that may decode at once; one more gets {@code MEDIA_BUSY}. Bounds the memory decoding takes. */
    private int concurrentConfirms = 2;
    /**
     * A caller with this many unused uploads (pending or confirmed but never attached) <b>of one purpose</b> loses the oldest of that
     * purpose on the next upload URL (MEDIA-5: counted per owner and purpose, so an avatar upload never evicts a post picture).
     */
    private int maxUnusedPerOwner = 10;

    private Variants variants = new Variants();
    private Sweep sweep = new Sweep();

    /**
     * Longest side, in pixels, of each variant; a picture is only ever shrunk to fit, never enlarged. One set serves user and group
     * images. MEDIA-3: the largest avatar the app draws is 120 px (256 is about 2x) and a cover is cropped by the client to 3:1, so
     * 1200 gives 1200 x 400 (the largest slot is 928 x 309). The client keeps its own resize constants ({@code imageResize.ts}).
     */
    @Getter
    @Setter
    public static class Variants {
        private int avatarThumb = 96;
        private int avatarFull = 256;
        private int coverThumb = 480;
        private int coverFull = 1200;
        /** MEDIA-4: the whole bank QR picture, never cropped; big enough that the code still scans after the WebP re-encode. */
        private int qrThumb = 240;
        private int qrFull = 800;
        /** MEDIA-5: a picture in a post, never cropped; "HD" (1280 px) and a 480 px thumbnail for the feed. */
        private int postThumb = 480;
        private int postFull = 1280;
    }

    @Getter
    @Setter
    public static class Sweep {
        /** Off in the test profile, so a tick cannot touch a row a test holds. */
        private boolean enabled = true;
        /** False drains on the calling thread (the test profile). */
        private boolean async = true;
        private Duration interval = Duration.ofHours(1);
        private Duration initialDelay = Duration.ofMinutes(5);
        private int batchSize = 100;
        /** After this many failed deletes a row is left alone and logged at ERROR. */
        private int maxAttempts = 5;
        /** A {@code PENDING} row older than this was never confirmed. */
        private Duration pendingTtl = Duration.ofHours(1);
        /** A {@code READY} row older than this was never attached. */
        private Duration readyTtl = Duration.ofHours(24);
        /** A {@code DELETED} row older than this is purged. */
        private Duration purgeAfter = Duration.ofDays(90);
        /** MEDIA-5: how long after a picture moved between buckets its old objects are deleted (a reader may still hold the old URL). */
        private Duration cleanupGrace = Duration.ofMinutes(15);
        private int purgeBatch = 500;
    }
}
