package com.sportconnect.media.storage;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.TreeMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Signed read URLs for private pictures (MEDIA-1): AWS Signature Version 4 in the query string, for a GET of one object.
 *
 * <p>Why not the SDK's presigner: it signs with the current instant, so two calls a second apart give two different URLs and the
 * browser cache never hits. Here the signing time is the start of the current hour and the signature is valid for two hours from
 * it, so every call inside one hour returns the same text, and every URL is valid for at least another hour. The algorithm is
 * the one {@code infra/scripts/verify-media-storage.mjs} signs with and is checked against AWS's published example.
 */
@Component
public class PrivateUrlSigner {

    private static final DateTimeFormatter AMZ_DATE = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC);
    /** The signature's lifetime from the start of its hour. */
    static final Duration VALIDITY = Duration.ofHours(2);

    private final String endpoint;
    private final String region;
    private final String accessKeyId;
    private final String secretAccessKey;

    @Autowired
    public PrivateUrlSigner(com.sportconnect.media.config.MediaProperties properties) {
        this(properties.getEndpoint(), properties.getRegion(), properties.getAccessKeyId(), properties.getSecretAccessKey());
    }

    PrivateUrlSigner(String endpoint, String region, String accessKeyId, String secretAccessKey) {
        this.endpoint = endpoint.replaceAll("/+$", "");
        this.region = region;
        this.accessKeyId = accessKeyId;
        this.secretAccessKey = secretAccessKey;
    }

    /** A signed GET URL for {@code /bucket/key}, the same text for every call inside the same hour. */
    public String signedGetUrl(String bucket, String key, Instant now) {
        URI base = URI.create(endpoint);
        String path = "/" + encode(bucket) + "/" + encodePath(key);
        String host = base.getPort() == -1 ? base.getHost() : base.getHost() + ":" + base.getPort();
        String query = presignQuery("GET", host, path, region, accessKeyId, secretAccessKey,
                now.truncatedTo(ChronoUnit.HOURS), VALIDITY, Map.of());
        return base.getScheme() + "://" + host + path + "?" + query;
    }

    /** The signed query string; separate from the URL so it can be checked against AWS's published example. */
    static String presignQuery(String method, String host, String canonicalPath, String region, String accessKeyId,
                               String secretAccessKey, Instant signingTime, Duration validity, Map<String, String> extra) {
        String amzDate = AMZ_DATE.format(signingTime);
        String date = DATE.format(signingTime);
        String scope = date + "/" + region + "/s3/aws4_request";
        TreeMap<String, String> query = new TreeMap<>(extra);
        query.put("X-Amz-Algorithm", "AWS4-HMAC-SHA256");
        query.put("X-Amz-Credential", accessKeyId + "/" + scope);
        query.put("X-Amz-Date", amzDate);
        query.put("X-Amz-Expires", Long.toString(validity.toSeconds()));
        query.put("X-Amz-SignedHeaders", "host");
        StringBuilder canonicalQuery = new StringBuilder();
        for (Map.Entry<String, String> parameter : query.entrySet()) {
            if (canonicalQuery.length() > 0) {
                canonicalQuery.append('&');
            }
            canonicalQuery.append(encode(parameter.getKey())).append('=').append(encode(parameter.getValue()));
        }
        String canonicalRequest = method + "\n" + canonicalPath + "\n" + canonicalQuery + "\nhost:" + host + "\n\nhost\nUNSIGNED-PAYLOAD";
        String stringToSign = "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex(sha256(canonicalRequest));
        byte[] signingKey = hmac(hmac(hmac(hmac(("AWS4" + secretAccessKey).getBytes(StandardCharsets.UTF_8), date), region), "s3"),
                "aws4_request");
        return canonicalQuery + "&X-Amz-Signature=" + hex(hmac(signingKey, stringToSign));
    }

    private static String encodePath(String key) {
        StringBuilder out = new StringBuilder();
        for (String part : key.split("/")) {
            if (!part.isEmpty()) {
                if (out.length() > 0) {
                    out.append('/');
                }
                out.append(encode(part));
            }
        }
        return out.toString();
    }

    /** RFC 3986: everything but unreserved characters is percent-encoded, as SigV4 requires. */
    private static String encode(String value) {
        StringBuilder out = new StringBuilder();
        for (byte b : value.getBytes(StandardCharsets.UTF_8)) {
            char c = (char) (b & 0xff);
            if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~') {
                out.append(c);
            } else {
                out.append('%').append(String.format("%02X", b & 0xff));
            }
        }
        return out.toString();
    }

    private static byte[] hmac(byte[] key, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA256 is not available", e);
        }
    }

    private static byte[] sha256(String data) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(data.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder();
        for (byte b : bytes) {
            out.append(String.format("%02x", b & 0xff));
        }
        return out.toString();
    }
}
