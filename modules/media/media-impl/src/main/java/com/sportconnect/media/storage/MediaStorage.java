package com.sportconnect.media.storage;

import java.time.Duration;
import java.util.Map;

/**
 * The few object-store operations the media module needs (MEDIA-1), so the S3 client is one replaceable seam: Cloudflare R2 in
 * production, MinIO in dev and in the integration tests, a mock in the unit tests. Every method throws
 * {@link MediaStorageException} when the store fails; "not there" is a normal answer, not a failure.
 */
public interface MediaStorage {

    /** What a HEAD returns; {@code null} from {@link #head} means no such object. */
    record ObjectInfo(long sizeBytes) {
    }

    /** A presigned upload: the URL and the headers its signature covers (the client must send them unchanged). */
    record PresignedPut(String url, Map<String, String> headers) {
    }

    ObjectInfo head(String bucket, String key);

    /** The whole object. The caller has checked the size with {@link #head} first. */
    byte[] get(String bucket, String key);

    void put(String bucket, String key, byte[] data, String contentType, String cacheControl);

    /** Idempotent: deleting a missing object succeeds. */
    void delete(String bucket, String key);

    /** A presigned PUT whose signature covers the content type and the exact content length. Local computation, no request. */
    PresignedPut presignPut(String bucket, String key, String contentType, long contentLength, Duration ttl);
}
