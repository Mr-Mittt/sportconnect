import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/app/apiClient';
import { getApiError } from '@/shared/lib/apiError';
import { ImageResizeError, imageKindFor, type CropArea, resizeImage, type ResizedImage } from '@/shared/lib/imageResize';
import { putToStorage, StorageUploadError } from '@/shared/lib/putToStorage';
import type { ApiResponse } from '@/shared/types/api';
import type { MediaPurpose, MediaResponse, UploadUrlRequest, UploadUrlResponse } from '@/shared/types/media';

/** Pause before the one retry of a confirm the server could not take right now (`MEDIA_BUSY`, `MEDIA_STORAGE_UNAVAILABLE`). */
const RETRY_DELAY_MS = 1500;

/**
 * The client's own code for a PUT that did not land (the store refused it, the connection dropped, or the browser
 * blocked it with a CORS refusal): there is no server answer to read a code from. Copy: `errors:codes`.
 */
export const UPLOAD_FAILED_CODE = 'MEDIA_UPLOAD_FAILED';

/** Where an upload is. `failed.errorCode` is a server code, `MEDIA_UPLOAD_FAILED`, or null for anything unrecognised. */
export type ImageUploadState =
  | { status: 'idle' }
  | { status: 'resizing' }
  | { status: 'uploading'; progress: number }
  | { status: 'confirming' }
  | { status: 'done'; mediaId: string }
  | { status: 'failed'; errorCode: string | null };

/** Options of one `start`. */
export interface StartOptions {
  /** Ask the server to release the caller's unused uploads of this purpose with the first upload URL (MEDIA-6). */
  releaseUnused?: boolean;
}

export interface ImageUpload {
  state: ImageUploadState;
  /** Object URL of the resized picture, for a preview while it is uploading and after; revoked when replaced or reset. */
  previewUrl: string | null;
  /** Resizes and uploads a picked file. Resolves to the confirmed `mediaId`, or `null` when it failed or was cancelled. */
  start: (file: File, crop?: CropArea, options?: StartOptions) => Promise<string | null>;
  /** Stops an upload in flight and goes back to idle (the resized bytes are dropped). */
  cancel: () => void;
  /** Uploads the kept resized bytes again (a failed upload, or a `mediaId` the server no longer has). Same result as `start`. */
  retry: () => Promise<string | null>;
  /** Back to idle, dropping the kept bytes and the preview. */
  reset: () => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The one place a thrown value becomes the code shown to the user. */
function codeFor(error: unknown): string | null {
  if (error instanceof ImageResizeError) return error.code;
  if (error instanceof StorageUploadError) return UPLOAD_FAILED_CODE;
  const apiError = getApiError(error);
  if (apiError.code !== undefined) return apiError.code;
  return apiError.category === 'NETWORK' ? UPLOAD_FAILED_CODE : null;
}

function isCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

interface Stages {
  uploading: (progress: number) => void;
  confirming: () => void;
}

/**
 * Asks for a slot, PUTs the bytes, confirms. Recovers by itself from what is not the user's doing, each at most once
 * (MEDIA-1's `MEDIA_EXPIRED` contract): a confirm that says the upload is gone (`MEDIA_EXPIRED`, `MEDIA_NOT_FOUND`: evicted
 * by newer uploads or swept) starts again with a new slot and the same bytes; `MEDIA_NOT_UPLOADED` puts the bytes to the same
 * URL again while it is valid, else to a new one; `MEDIA_BUSY` and `MEDIA_STORAGE_UNAVAILABLE` wait and confirm again.
 * Anything else, or a second failure of the same kind, is thrown.
 */
async function transfer(
  image: ResizedImage,
  purpose: MediaPurpose,
  signal: AbortSignal,
  stages: Stages,
  delayMs: number,
  releaseUnused: boolean,
): Promise<string> {
  const requestSlot = async (release: boolean): Promise<UploadUrlResponse> => {
    const body: UploadUrlRequest = {
      purpose,
      contentType: image.contentType,
      sizeBytes: image.blob.size,
      ...(release ? { releaseUnused: true } : {}),
    };
    const response = await apiClient.post<ApiResponse<UploadUrlResponse>>('/media/upload-url', body, { signal });
    return response.data.data;
  };
  // only the first URL carries the clean-up: a restart after an expiry must not release the user's other pictures
  let slot = await requestSlot(releaseUnused);
  let restarted = false;
  let reputted = false;
  let waited = false;
  let needPut = true;
  for (;;) {
    if (needPut) {
      stages.uploading(0);
      await putToStorage(slot.uploadUrl, image.blob, slot.headers, stages.uploading, signal);
    }
    stages.confirming();
    try {
      const response = await apiClient.post<ApiResponse<MediaResponse>>(`/media/${slot.mediaId}/confirm`, undefined, { signal });
      return response.data.data.mediaId;
    } catch (error) {
      if (isCancelled(error) || getApiError(error).canceled) throw error;
      const code = getApiError(error).code;
      if (code === 'MEDIA_EXPIRED' || code === 'MEDIA_NOT_FOUND') {
        if (restarted) throw error;
        restarted = true;
        slot = await requestSlot(false);
        needPut = true;
      } else if (code === 'MEDIA_NOT_UPLOADED') {
        if (reputted) throw error;
        reputted = true;
        if (Date.parse(slot.expiresAt) <= Date.now()) {
          slot = await requestSlot(false);
        }
        needPut = true;
      } else if (code === 'MEDIA_BUSY' || code === 'MEDIA_STORAGE_UNAVAILABLE') {
        if (waited) throw error;
        waited = true;
        await sleep(delayMs);
        needPut = false;
      } else {
        throw error;
      }
    }
  }
}

/**
 * CLIENT-MEDIA-1: the shared upload flow for one picture slot (an avatar, a cover): pick, resize on a canvas, presigned
 * PUT with progress, confirm, hand back the `mediaId`. Shared on purpose: CLIENT-MEDIA-2 (group pictures) and later post
 * images reuse it; nothing here knows about profiles. A picture slot owns one hook instance.
 *
 * The resized bytes are kept until `reset`, `cancel` or unmount, so a failed step can be retried, and a `mediaId` the
 * server later drops (evicted at 10 unused uploads, swept) can be replaced without asking the user to pick the file again.
 * `start` and `retry` never reject: a failure ends in `state.status === 'failed'` and a `null` result.
 *
 * @param purpose which picture this slot is for; fixes the crop (square for an avatar) and what the server does with it
 * @param retryDelayMs pause before the one retry of a busy or unavailable store (tests pass 0)
 */
export function useImageUpload(purpose: MediaPurpose, retryDelayMs: number = RETRY_DELAY_MS): ImageUpload {
  const [state, setState] = useState<ImageUploadState>({ status: 'idle' });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const kept = useRef<ResizedImage | null>(null);
  const controller = useRef<AbortController | null>(null);
  const run = useRef(0);
  const preview = useRef<string | null>(null);

  const dropPreview = useCallback(() => {
    if (preview.current !== null) {
      URL.revokeObjectURL(preview.current);
      preview.current = null;
    }
    setPreviewUrl(null);
  }, []);

  const abort = useCallback(() => {
    run.current += 1;
    controller.current?.abort();
    controller.current = null;
  }, []);

  useEffect(
    () => () => {
      run.current += 1;
      controller.current?.abort();
      if (preview.current !== null) URL.revokeObjectURL(preview.current);
    },
    [],
  );

  const upload = useCallback(
    async (image: ResizedImage, releaseUnused = false): Promise<string | null> => {
      const mine = ++run.current;
      const own = new AbortController();
      controller.current = own;
      const live = () => run.current === mine;
      try {
        const mediaId = await transfer(
          image,
          purpose,
          own.signal,
          {
            uploading: (progress) => live() && setState({ status: 'uploading', progress }),
            confirming: () => live() && setState({ status: 'confirming' }),
          },
          retryDelayMs,
          releaseUnused,
        );
        if (!live()) return null;
        setState({ status: 'done', mediaId });
        return mediaId;
      } catch (error) {
        if (!live() || isCancelled(error) || getApiError(error).canceled) return null;
        setState({ status: 'failed', errorCode: codeFor(error) });
        return null;
      }
    },
    [purpose, retryDelayMs],
  );

  const start = useCallback(
    async (file: File, crop?: CropArea, options?: StartOptions): Promise<string | null> => {
      abort();
      const mine = ++run.current;
      kept.current = null;
      dropPreview();
      setState({ status: 'resizing' });
      let image: ResizedImage;
      try {
        image = await resizeImage(file, imageKindFor(purpose), undefined, crop);
      } catch (error) {
        if (run.current === mine) setState({ status: 'failed', errorCode: codeFor(error) });
        return null;
      }
      if (run.current !== mine) return null;
      kept.current = image;
      preview.current = URL.createObjectURL(image.blob);
      setPreviewUrl(preview.current);
      return upload(image, options?.releaseUnused === true);
    },
    [abort, dropPreview, purpose, upload],
  );

  const retry = useCallback(async (): Promise<string | null> => {
    if (kept.current === null) return null;
    abort();
    return upload(kept.current);
  }, [abort, upload]);

  const reset = useCallback(() => {
    abort();
    kept.current = null;
    dropPreview();
    setState({ status: 'idle' });
  }, [abort, dropPreview]);

  const cancel = reset;

  return { state, previewUrl, start, cancel, retry, reset };
}
