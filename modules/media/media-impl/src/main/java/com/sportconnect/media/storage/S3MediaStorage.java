package com.sportconnect.media.storage;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

/** {@link MediaStorage} over the AWS SDK v2 S3 client; works against Cloudflare R2 and MinIO alike. */
@Component
public class S3MediaStorage implements MediaStorage {

    private final S3Client s3;
    private final S3Presigner presigner;

    public S3MediaStorage(S3Client s3, S3Presigner presigner) {
        this.s3 = s3;
        this.presigner = presigner;
    }

    @Override
    public ObjectInfo head(String bucket, String key) {
        try {
            return new ObjectInfo(s3.headObject(HeadObjectRequest.builder().bucket(bucket).key(key).build()).contentLength());
        } catch (NoSuchKeyException e) {
            return null;
        } catch (S3Exception e) {
            if (e.statusCode() == 404) {
                return null; // a HEAD has no body, so some stores answer a plain 404 instead of NoSuchKey
            }
            throw failure("head", bucket, key, e);
        } catch (SdkException e) {
            throw failure("head", bucket, key, e);
        }
    }

    @Override
    public byte[] get(String bucket, String key) {
        try {
            return s3.getObjectAsBytes(GetObjectRequest.builder().bucket(bucket).key(key).build()).asByteArray();
        } catch (SdkException e) {
            throw failure("get", bucket, key, e);
        }
    }

    @Override
    public void put(String bucket, String key, byte[] data, String contentType, String cacheControl) {
        try {
            s3.putObject(PutObjectRequest.builder().bucket(bucket).key(key).contentType(contentType)
                    .cacheControl(cacheControl).build(), RequestBody.fromBytes(data));
        } catch (SdkException e) {
            throw failure("put", bucket, key, e);
        }
    }

    @Override
    public void delete(String bucket, String key) {
        try {
            s3.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(key).build());
        } catch (SdkException e) {
            throw failure("delete", bucket, key, e);
        }
    }

    @Override
    public PresignedPut presignPut(String bucket, String key, String contentType, long contentLength, Duration ttl) {
        try {
            var presigned = presigner.presignPutObject(PutObjectPresignRequest.builder()
                    .signatureDuration(ttl)
                    .putObjectRequest(PutObjectRequest.builder().bucket(bucket).key(key)
                            .contentType(contentType).contentLength(contentLength).build())
                    .build());
            // The client must repeat what the signature covers, except what the browser sets itself.
            Map<String, String> headers = new LinkedHashMap<>();
            for (Map.Entry<String, List<String>> header : presigned.signedHeaders().entrySet()) {
                String name = header.getKey();
                if (!name.equalsIgnoreCase("host") && !name.equalsIgnoreCase("content-length")) {
                    headers.put(name, String.join(",", header.getValue()));
                }
            }
            return new PresignedPut(presigned.url().toString(), headers);
        } catch (SdkException e) {
            throw failure("presign", bucket, key, e);
        }
    }

    private static MediaStorageException failure(String operation, String bucket, String key, Exception cause) {
        return new MediaStorageException("Object store " + operation + " failed for " + bucket + "/" + key, cause);
    }
}
