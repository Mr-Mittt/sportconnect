import { apiClient } from '@/app/apiClient';

/**
 * MEDIA-6: tells the server that an upload the user dropped (a picture removed from a composer before posting) can go, so it no
 * longer counts toward the limit of 10 unused uploads. Best effort: it never throws, because the server's sweep deletes an
 * unused upload anyway, and a failure here must not get in the user's way.
 */
export async function releaseUpload(mediaId: string): Promise<void> {
  try {
    await apiClient.delete(`/media/${mediaId}`);
  } catch {
    // swept later
  }
}
