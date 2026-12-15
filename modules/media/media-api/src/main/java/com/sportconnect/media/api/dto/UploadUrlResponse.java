package com.sportconnect.media.api.dto;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Where and how to upload. The client PUTs the file bytes to {@code uploadUrl} with exactly these {@code headers}
 * (and the browser's own Content-Length), then calls confirm.
 *
 * @param mediaId   the id to confirm and, later, to attach
 * @param uploadUrl a presigned PUT to the private bucket, valid until {@code expiresAt}
 * @param headers   headers the signature covers; the PUT must send them unchanged
 * @param expiresAt when the upload URL stops working
 */
public record UploadUrlResponse(UUID mediaId, String uploadUrl, Map<String, String> headers, Instant expiresAt) {
}
