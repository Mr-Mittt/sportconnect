import { useCallback, useMemo, useRef, useState } from 'react';

/** CLIENT-MEDIA-4: the most pictures one post carries (the server's limit, `POST_MEDIA_LIMIT`). */
export const MAX_POST_PICTURES = 10;

/**
 * How many pictures upload at once. The server decodes at most two confirms at a time (`app.media.concurrent-confirms`, a memory
 * guard) and answers a third with `503 MEDIA_BUSY`, so ten pictures started together would fail at random; the rest wait here.
 */
export const MAX_PARALLEL_UPLOADS = 2;

/**
 * How far a picture is: `queued` (waiting for a free upload place), `working` (resizing, uploading, confirming), ready with its
 * `mediaId`, or failed. A slot reports `working`, `done` and `failed`; only the draft moves a picture from `queued` to `working`.
 */
export type PictureReport =
  | { status: 'queued' }
  | { status: 'working' }
  | { status: 'done'; mediaId: string }
  | { status: 'failed' };

export interface DraftPicture {
  /** Stable id of this slot (never the `mediaId`, which only exists once the upload is confirmed). */
  key: string;
  file: File;
  report: PictureReport;
  /**
   * MEDIA-6: the first picture put into an empty composer asks the server to release the user's unused uploads (what earlier
   * visits left behind) with its upload URL, so those never count against the limit of 10. It uploads alone until it is
   * done, so no other picture of this composer can have an upload URL the clean-up would release.
   */
  releaseUnused?: boolean;
}

/** Starts waiting pictures, in order, while fewer than `MAX_PARALLEL_UPLOADS` are working. */
function startWaiting(list: DraftPicture[]): DraftPicture[] {
  if (list.some((item) => item.releaseUnused === true && item.report.status === 'working'))
    return list;
  let free = MAX_PARALLEL_UPLOADS - list.filter((item) => item.report.status === 'working').length;
  if (free <= 0) return list;
  return list.map((item) => {
    if (item.report.status !== 'queued' || free <= 0) return item;
    // the clean-up picture goes out alone: nothing else starts until it is done
    free = item.releaseUnused === true ? 0 : free - 1;
    return { ...item, report: { status: 'working' } };
  });
}

export interface PostPictureDraft {
  items: DraftPicture[];
  /** `mediaId`s of the finished pictures, in the order the user arranged them (this is what the post sends). */
  mediaIds: string[];
  /** A picture is waiting, resizing or uploading: the post cannot be sent yet. */
  isBusy: boolean;
  /** A picture failed: the user retries or removes it before sending. */
  hasFailed: boolean;
  /** Adds the picked files in order, up to the limit. Returns how many were left out. */
  add: (files: File[]) => number;
  remove: (key: string) => void;
  /** Moves a picture one place (-1 earlier, +1 later); at either end nothing happens. */
  move: (key: string, delta: -1 | 1) => void;
  report: (key: string, report: PictureReport) => void;
  clear: () => void;
}

/**
 * CLIENT-MEDIA-4: the pictures of a post being written: which files were picked, in what order, and how far each one is.
 * Each picture is uploaded by its own `PostPictureSlot` (one `useImageUpload` per picture) and reports here; this hook keeps
 * the list, lets only `MAX_PARALLEL_UPLOADS` pictures upload at a time (the others are `queued` and start in order as places
 * free up), and answers "can the post be sent" (`isBusy`, `hasFailed`) and "which ids, in which order" (`mediaIds`).
 */
export function usePostPictureDraft(): PostPictureDraft {
  const [items, setItems] = useState<DraftPicture[]>([]);
  const counter = useRef(0);
  // The list as it stands right now, kept by every change below, so the cap holds even for two picks in the same tick.
  const latest = useRef<DraftPicture[]>([]);

  const commit = useCallback((next: DraftPicture[]) => {
    latest.current = startWaiting(next);
    setItems(latest.current);
  }, []);

  const add = useCallback(
    (files: File[]): number => {
      const room = Math.max(0, MAX_POST_PICTURES - latest.current.length);
      const accepted = files.slice(0, room);
      if (accepted.length > 0) {
        const emptyBefore = latest.current.length === 0;
        const added = accepted.map<DraftPicture>((file, index) => ({
          key: `picture-${++counter.current}`,
          file,
          report: { status: 'queued' },
          ...(emptyBefore && index === 0 ? { releaseUnused: true } : {}),
        }));
        commit([...latest.current, ...added]);
      }
      return files.length - accepted.length;
    },
    [commit],
  );

  const remove = useCallback(
    (key: string) => commit(latest.current.filter((item) => item.key !== key)),
    [commit],
  );

  const move = useCallback(
    (key: string, delta: -1 | 1) => {
      const list = [...latest.current];
      const from = list.findIndex((item) => item.key === key);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= list.length) return;
      [list[from], list[to]] = [list[to], list[from]];
      commit(list);
    },
    [commit],
  );

  const report = useCallback(
    (key: string, next: PictureReport) => {
      // A slot never reports `queued`, and a waiting picture stays waiting until the draft starts it.
      commit(
        latest.current.map((item) =>
          item.key === key && next.status !== 'queued' && item.report.status !== 'queued'
            ? {
                ...item,
                report: next,
                ...(next.status === 'working' ? {} : { releaseUnused: false }),
              }
            : item,
        ),
      );
    },
    [commit],
  );

  const clear = useCallback(() => commit([]), [commit]);

  return useMemo(() => {
    const mediaIds = items.flatMap((item) =>
      item.report.status === 'done' ? [item.report.mediaId] : [],
    );
    return {
      items,
      mediaIds,
      isBusy: items.some(
        (item) => item.report.status === 'working' || item.report.status === 'queued',
      ),
      hasFailed: items.some((item) => item.report.status === 'failed'),
      add,
      remove,
      move,
      report,
      clear,
    };
  }, [items, add, remove, move, report, clear]);
}
