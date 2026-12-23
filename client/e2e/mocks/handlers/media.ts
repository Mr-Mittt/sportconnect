import { http, HttpResponse, type HttpHandler } from 'msw';
import type { UploadUrlRequest, UploadUrlResponse, MediaResponse } from '../../../src/shared/types/media.ts';
import { apiError } from './auth.ts';

/**
 * CLIENT-MEDIA-1: stands in for MEDIA-1's endpoints. `upload-url` hands out a URL this same server serves (the real one
 * points at the object store), `PUT` marks the id uploaded, `confirm` answers `READY` only for an uploaded id (400
 * `MEDIA_NOT_UPLOADED` otherwise). Ids are random, so one process-wide map is safe across parallel tests.
 */
const uploaded = new Set<string>();
const issued = new Set<string>();

/** Public CDN stand-in the profile handler turns a `mediaId` into (`friends.ts`). */
export function mockMediaUrl(mediaId: string, purpose: 'avatar' | 'cover'): string {
  return `/images/mock-media-${purpose}-${mediaId.slice(0, 8)}.webp`;
}

/**
 * CLIENT-GROUP-FUND-6: the signed private URL the fund handler turns a QR `mediaId` into. A data URI (a small black and white pattern), so the
 * picture loads in e2e without a file server; the real one is a signed URL that expires after an hour.
 */
export function mockQrUrl(): string {
  const cells = [0, 1, 2, 4, 5, 6, 7, 9, 10, 12, 14, 15, 17, 19, 20, 21, 22, 24];
  const rects = cells.map((cell) => `<rect x="${(cell % 5) * 8 + 4}" y="${Math.floor(cell / 5) * 8 + 4}" width="8" height="8"/>`).join('');
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#fff"/>${rects}</svg>`)}`;
}

export function forgetMedia(mediaId: string): void {
  issued.delete(mediaId);
  uploaded.delete(mediaId);
}

export const mediaHandlers: HttpHandler[] = [
  http.post('/api/media/upload-url', async ({ request }) => {
    const body = (await request.json()) as UploadUrlRequest;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(body.contentType)) {
      return HttpResponse.json(apiError('Type not allowed', 'MEDIA_TYPE_NOT_ALLOWED'), { status: 400 });
    }
    const mediaId = crypto.randomUUID();
    issued.add(mediaId);
    const data: UploadUrlResponse = {
      mediaId,
      uploadUrl: `/api/mock-storage/${mediaId}`,
      headers: { 'Content-Type': body.contentType },
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    };
    return HttpResponse.json({ success: true, message: 'ok', data, timestamp: new Date().toISOString() });
  }),
  http.put('/api/mock-storage/:mediaId', ({ params }) => {
    const mediaId = String(params.mediaId);
    if (issued.has(mediaId)) uploaded.add(mediaId);
    return new HttpResponse(null, { status: 200 });
  }),
  http.post('/api/media/:mediaId/confirm', ({ params }) => {
    const mediaId = String(params.mediaId);
    if (!issued.has(mediaId)) {
      return HttpResponse.json(apiError('Media not found', 'MEDIA_NOT_FOUND'), { status: 409 });
    }
    if (!uploaded.has(mediaId)) {
      return HttpResponse.json(apiError('Not uploaded', 'MEDIA_NOT_UPLOADED'), { status: 400 });
    }
    const data: MediaResponse = { mediaId, status: 'READY', width: 512, height: 512 };
    return HttpResponse.json({ success: true, message: 'ok', data, timestamp: new Date().toISOString() });
  }),
];
