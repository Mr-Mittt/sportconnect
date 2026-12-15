import { IconPhoto } from '@tabler/icons-react';
import i18next from 'i18next';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ImageUploadState } from '@/shared/hooks/useImageUpload';
import { ACCEPTED_IMAGE_TYPES, type ImageKind } from '@/shared/lib/imageResize';
import { cn } from '@/shared/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';

interface ImageUploadFieldProps {
  /** Square avatar or wide cover: picks the frame the picture is shown in. */
  kind: ImageKind;
  /** Visible name of the picture ("Avatar", "Cover"); also names the buttons and the file input for screen readers. */
  label: string;
  /** The picture the account has now (a URL), shown until a new one is picked or the picture is removed. */
  currentUrl: string | null;
  /** The resized picture just picked (an object URL), shown instead of `currentUrl` from the pick on. */
  previewUrl: string | null;
  state: ImageUploadState;
  /** The user asked to remove the current picture; nothing is shown until they pick another. */
  removed: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
  onCancel: () => void;
  onRetry: () => void;
  /** The line shown once the upload is ready; defaults to "Ready. Save to apply." (a form with no Save button says what applies it). */
  doneText?: string;
}

/** The line for a failed upload: the client's copy for the code (`errors:codes`), else a generic one. Never server prose. */
function failureText(errorCode: string | null, fallback: string): string {
  const key = `errors:codes.${errorCode ?? ''}`;
  return errorCode !== null && i18next.exists(key) ? i18next.t(key) : fallback;
}

/**
 * CLIENT-MEDIA-1: one picture slot of a form (an avatar or a cover): the picture, "Change" / "Remove", and while a
 * pick is on its way a progress bar with "Cancel", or, when it failed, the reason with "Retry". Presentational and
 * controlled (client/CLAUDE.md): `useImageUpload` owns the flow, the form owns `removed`; shared so group pictures
 * (CLIENT-MEDIA-2) reuse it. "Retry" shows only when resized bytes were kept (`previewUrl` set): a file that never
 * decoded has nothing to retry and the user simply picks again.
 */
export function ImageUploadField({
  kind,
  label,
  currentUrl,
  previewUrl,
  state,
  removed,
  onPick,
  onRemove,
  onCancel,
  onRetry,
  doneText,
}: ImageUploadFieldProps) {
  const { t } = useTranslation('sharedComponents');
  const input = useRef<HTMLInputElement>(null);
  const busy = state.status === 'resizing' || state.status === 'uploading' || state.status === 'confirming';
  const shown = removed ? null : (previewUrl ?? currentUrl);
  const progress = state.status === 'uploading' ? Math.round(state.progress * 100) : null;

  const statusText =
    state.status === 'resizing'
      ? t('imageUpload.resizing')
      : state.status === 'uploading'
        ? t('imageUpload.uploading', { percent: progress })
        : state.status === 'confirming'
          ? t('imageUpload.confirming')
          : state.status === 'done'
            ? (doneText ?? t('imageUpload.done'))
            : null;

  return (
    <div className="flex flex-col gap-2">
      <span className="text-2sm font-medium text-text-primary">{label}</span>
      <div className="flex items-center gap-3">
        {kind === 'avatar' ? (
          <Avatar className="size-16">
            {shown !== null && <AvatarImage src={shown} alt="" />}
            <AvatarFallback>
              <IconPhoto size={24} aria-hidden="true" />
            </AvatarFallback>
          </Avatar>
        ) : (
          <div className="relative aspect-[3/1] w-48 shrink-0 overflow-hidden rounded-lg border-hairline border-border bg-surface-1">
            {shown !== null ? (
              <img src={shown} alt="" className="absolute inset-0 size-full object-cover" />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-text-muted">
                <IconPhoto size={24} aria-hidden="true" />
              </span>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={busy} onClick={() => input.current?.click()} aria-label={t('imageUpload.change', { label })}>
            {t('imageUpload.changeText')}
          </Button>
          {shown !== null && !busy && (
            <Button type="button" variant="ghost" onClick={onRemove} aria-label={t('imageUpload.remove', { label })}>
              {t('imageUpload.removeText')}
            </Button>
          )}
          {busy && (
            <Button type="button" variant="ghost" onClick={onCancel} aria-label={t('imageUpload.cancel', { label })}>
              {t('imageUpload.cancelText')}
            </Button>
          )}
          {state.status === 'failed' && previewUrl !== null && (
            <Button type="button" variant="ghost" onClick={onRetry} aria-label={t('imageUpload.retry', { label })}>
              {t('imageUpload.retryText')}
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(',')}
          className="hidden"
          aria-label={t('imageUpload.fileInput', { label })}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Reset so picking the same file again after a failure or a remove still fires a change.
            event.target.value = '';
            if (file !== undefined) onPick(file);
          }}
        />
      </div>
      {progress !== null && (
        <div
          role="progressbar"
          aria-label={t('imageUpload.progressLabel', { label })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-1.5 w-full overflow-hidden rounded-full bg-surface-1"
        >
          <div className="h-full bg-accent-solid transition-[width]" style={{ width: `${progress}%` }} />
        </div>
      )}
      <p
        role={state.status === 'failed' ? 'alert' : 'status'}
        className={cn('min-h-4 text-2sm', state.status === 'failed' ? 'text-text-danger' : 'text-text-muted')}
      >
        {state.status === 'failed' ? failureText(state.errorCode, t('imageUpload.failed')) : statusText}
      </p>
    </div>
  );
}
