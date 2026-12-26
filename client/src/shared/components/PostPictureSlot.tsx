import {
  IconChevronLeft,
  IconChevronRight,
  IconPhoto,
  IconRefresh,
  IconX,
} from '@tabler/icons-react';
import i18next from 'i18next';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useImageUpload } from '@/shared/hooks/useImageUpload';
import type { PictureReport } from '@/shared/hooks/usePostPictureDraft';
import { releaseUpload } from '@/shared/lib/releaseUpload';
import { cn } from '@/shared/lib/utils';
import type { MediaPurpose } from '@/shared/types/media';

interface PostPictureSlotProps {
  /** Position in the strip, 1-based: only used to name the buttons ("Remove picture 2"). */
  position: number;
  /** The slot's id in the draft; `onReport` gets it back so the draft's own stable callback can be passed straight in. */
  itemKey: string;
  file: File;
  /** False while the picture waits for a free upload place (the draft starts it); nothing is sent before that. */
  active: boolean;
  /** MEDIA-6: this is the first picture of an empty composer: its upload URL also releases the user's unused uploads. */
  releaseUnused?: boolean;
  /** `POST_PUBLIC` for a post with a sport, else `POST_PRIVATE`. Read when the upload starts: the server fixes a mismatch at save (B13). */
  purpose: MediaPurpose;
  onReport: (key: string, report: PictureReport) => void;
  onRemove: () => void;
  onMove: (delta: -1 | 1) => void;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  /** Test seam: pause before the one retry of a busy store (the hook's default otherwise). */
  retryDelayMs?: number;
}

/** The client's copy for a failed picture's code (`errors:codes`), else the generic line. Never server prose. */
function failureText(code: string | null, fallback: string): string {
  const key = `errors:codes.${code ?? ''}`;
  return code !== null && i18next.exists(key) ? i18next.t(key) : fallback;
}

/**
 * CLIENT-MEDIA-4: one picture of the post composer. Starts uploading its file when it appears (resize to 1280 px, presigned PUT,
 * confirm: `useImageUpload`), shows the resized picture with progress, and tells the draft how it is doing. The user can move
 * it earlier or later, remove it, or retry a failed upload. One slot owns one hook instance, so pictures upload side by side.
 */
export function PostPictureSlot({
  position,
  itemKey,
  file,
  active,
  releaseUnused,
  purpose,
  onReport,
  onRemove,
  onMove,
  canMoveEarlier,
  canMoveLater,
  retryDelayMs,
}: PostPictureSlotProps) {
  const { t } = useTranslation('sharedComponents');
  const upload = useImageUpload(purpose, retryDelayMs);
  const { start, state } = upload;

  useEffect(() => {
    if (active) void start(file, undefined, { releaseUnused: releaseUnused === true });
    // One upload per picked file, started when its turn comes: a later sport change does not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, active]);

  useEffect(() => {
    if (!active) return;
    if (state.status === 'done') onReport(itemKey, { status: 'done', mediaId: state.mediaId });
    else if (state.status === 'failed') onReport(itemKey, { status: 'failed' });
    else onReport(itemKey, { status: 'working' });
  }, [state, active, itemKey, onReport]);

  const progress = state.status === 'uploading' ? Math.round(state.progress * 100) : null;
  const failed = state.status === 'failed';
  const working =
    state.status === 'resizing' || state.status === 'uploading' || state.status === 'confirming';
  const name = { position };

  return (
    <li
      className="flex w-20 shrink-0 flex-col gap-1"
      data-testid="post-picture-slot"
      data-state={active ? state.status : 'queued'}
    >
      <div className="relative size-20 overflow-hidden rounded-lg border-hairline border-border bg-surface-1">
        {upload.previewUrl !== null ? (
          <img
            src={upload.previewUrl}
            alt=""
            className={cn('size-full object-cover', (working || failed) && 'opacity-60')}
          />
        ) : (
          <span className="flex size-full items-center justify-center text-text-muted">
            <IconPhoto size={20} aria-hidden="true" />
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            // a finished upload is released at once, so it stops counting toward the limit of unused uploads (MEDIA-6)
            if (state.status === 'done') void releaseUpload(state.mediaId);
            onRemove();
          }}
          aria-label={t('postPictures.remove', name)}
          className="absolute right-0.5 top-0.5 flex size-5 cursor-pointer items-center justify-center rounded-full bg-surface-2 text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
        >
          <IconX size={12} aria-hidden="true" />
        </button>
        {progress !== null && (
          <div
            role="progressbar"
            aria-label={t('postPictures.progress', name)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="absolute inset-x-0 bottom-0 h-1.5 bg-surface-1"
          >
            <div
              className="h-full bg-accent-solid transition-[width]"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>
      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={!canMoveEarlier}
          onClick={() => onMove(-1)}
          aria-label={t('postPictures.moveEarlier', name)}
          className="flex size-5 cursor-pointer items-center justify-center rounded text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-30"
        >
          <IconChevronLeft size={14} aria-hidden="true" />
        </button>
        {failed && upload.previewUrl !== null && (
          <button
            type="button"
            onClick={() => void upload.retry()}
            aria-label={t('postPictures.retry', name)}
            className="flex size-5 cursor-pointer items-center justify-center rounded text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
          >
            <IconRefresh size={14} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          disabled={!canMoveLater}
          onClick={() => onMove(1)}
          aria-label={t('postPictures.moveLater', name)}
          className="flex size-5 cursor-pointer items-center justify-center rounded text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-30"
        >
          <IconChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
      {failed && (
        <p role="alert" className="text-2xs text-text-danger">
          {failureText(state.errorCode, t('postPictures.failed'))}
        </p>
      )}
      {state.status === 'done' && <span className="sr-only">{t('postPictures.ready', name)}</span>}
    </li>
  );
}
