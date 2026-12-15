/**
 * CLIENT-MEDIA-1: the presigned PUT of the raw picture, straight to the object store. Deliberately not `apiClient`:
 * the store must not receive our bearer token (the signature is the credential), and axios cannot be told to leave
 * its default headers off a single call as simply as a plain request can. XHR rather than `fetch` because only XHR
 * reports upload progress.
 */

/** The store refused the PUT (`status`), or the connection failed (`status` null: a network drop, or a CORS refusal). */
export class StorageUploadError extends Error {
  readonly status: number | null;

  constructor(status: number | null) {
    super(status === null ? 'storage unreachable' : `storage answered ${status}`);
    this.name = 'StorageUploadError';
    this.status = status;
  }
}

/** Headers a browser sets itself and refuses to let a script set. */
const FORBIDDEN_HEADERS = new Set(['content-length', 'host']);

/**
 * PUTs `body` to `url` with exactly the `headers` the server returned (the signature covers them). `onProgress`
 * gets 0 to 1. Rejects with `StorageUploadError`, or with a `DOMException` named `AbortError` when `signal` aborts.
 */
export function putToStorage(
  url: string,
  body: Blob,
  headers: Record<string, string>,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) {
      if (!FORBIDDEN_HEADERS.has(name.toLowerCase())) {
        request.setRequestHeader(name, value);
      }
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress !== undefined) {
        onProgress(event.loaded / event.total);
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress?.(1);
        resolve();
      } else {
        reject(new StorageUploadError(request.status));
      }
    };
    request.onerror = () => reject(new StorageUploadError(null));
    request.onabort = () => reject(new DOMException('The upload was cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => request.abort(), { once: true });
    if (signal?.aborted === true) {
      reject(new DOMException('The upload was cancelled', 'AbortError'));
      return;
    }
    request.send(body);
  });
}
