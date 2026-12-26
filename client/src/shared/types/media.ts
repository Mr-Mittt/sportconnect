/**
 * CLIENT-MEDIA-1: hand-mirrored from the media module's records (`modules/media/media-api`, MEDIA-1):
 * `MediaPurpose` (MEDIA-4 added `GROUP_FUND_QR`, MEDIA-5 the two post purposes), `UploadUrlRequest`, `UploadUrlResponse` and `MediaResponse`. Nothing links these to the
 * Java side, so a change there is a change here.
 */

/** What a picture is for. The server fixes bucket and variant sizes from it; the client never chooses either. */
export type MediaPurpose =
  | 'USER_AVATAR'
  | 'USER_COVER'
  | 'GROUP_AVATAR'
  | 'GROUP_COVER'
  | 'GROUP_FUND_QR'
  | 'POST_PUBLIC'
  | 'POST_PRIVATE';

/** `POST /api/media/upload-url` body. */
export interface UploadUrlRequest {
  purpose: MediaPurpose;
  /** `image/jpeg`, `image/png` or `image/webp`. */
  contentType: string;
  sizeBytes: number;
  /** MEDIA-6: release the caller's unused uploads of this purpose first; a composer with no picture sends it with its first one. */
  releaseUnused?: boolean;
}

/** `POST /api/media/upload-url` answer: a presigned PUT for the raw file. */
export interface UploadUrlResponse {
  mediaId: string;
  /** Absolute presigned URL (a relative path under the mock server in e2e). Never sent our bearer token. */
  uploadUrl: string;
  /** Headers the PUT must carry exactly as given (the signature covers them). */
  headers: Record<string, string>;
  /** ISO instant the URL stops working (10 minutes by default). */
  expiresAt: string;
}

/** `MediaStatus` as the confirm endpoint reports it; confirm only ever answers `READY` or `ATTACHED`. */
export type MediaStatus = 'PENDING' | 'READY' | 'ATTACHED' | 'RELEASED' | 'DELETED';

/** `POST /api/media/{id}/confirm` answer. */
export interface MediaResponse {
  mediaId: string;
  status: MediaStatus;
  width: number;
  height: number;
}
