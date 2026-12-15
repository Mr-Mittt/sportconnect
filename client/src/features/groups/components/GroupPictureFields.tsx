import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GroupPictureKind } from '@/features/feed/types';
import { ImageCropDialog } from '@/shared/components/ImageCropDialog';
import { ImageUploadField } from '@/shared/components/ImageUploadField';
import { useImageUpload } from '@/shared/hooks/useImageUpload';
import { getApiError } from '@/shared/lib/apiError';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import type { CropArea } from '@/shared/lib/imageResize';

interface GroupPictureFieldsProps {
  avatarUrl: string | null;
  coverUrl: string | null;
  /** The pictures the user asked to remove (controlled by the form, like the profile's `PictureEdit.removed`). */
  removed: Record<GroupPictureKind, boolean>;
  /**
   * An upload is ready (confirmed): the form applies it (Settings: `PUT .../avatar|cover` at once; Create: keeps the id until the
   * group exists). A rejection with `MEDIA_NOT_FOUND` makes this component upload the kept bytes again and call once more;
   * any other rejection is shown under that picture.
   */
  onPicture: (kind: GroupPictureKind, mediaId: string) => Promise<void>;
  onRemove: (kind: GroupPictureKind) => void | Promise<void>;
  /** True while a picture is being prepared, uploaded or confirmed: the form keeps its own action disabled meanwhile. */
  onBusyChange?: (busy: boolean) => void;
  /** Text under the "ready" line of a finished upload; Create says the picture is applied with the group. */
  doneText?: string;
  /** A failure of the last `onRemove` per picture, shown under it (the form owns that mutation). */
  removeError?: Partial<Record<GroupPictureKind, string>>;
  /** Settings applies at once, so once applied the finished upload is cleared and the group's own (new) picture shows. */
  resetAfterApply?: boolean;
  idPrefix?: string;
}

const isBusy = (status: string) => status === 'resizing' || status === 'uploading' || status === 'confirming';

/**
 * CLIENT-MEDIA-2: the group's avatar and cover as two `ImageUploadField`s plus the crop dialog (cover 3:1), shared by the
 * Settings tab and the create form. It owns only the upload flow (`useImageUpload`, purposes `GROUP_AVATAR` / `GROUP_COVER`)
 * and the crop step; what a finished upload does is the form's (`onPicture`).
 */
export function GroupPictureFields({
  avatarUrl,
  coverUrl,
  removed,
  onPicture,
  onRemove,
  onBusyChange,
  doneText,
  removeError,
  resetAfterApply = false,
  idPrefix = 'group',
}: GroupPictureFieldsProps) {
  const { t } = useTranslation('groups');
  const avatarUpload = useImageUpload('GROUP_AVATAR');
  const coverUpload = useImageUpload('GROUP_COVER');
  const uploads = { avatar: avatarUpload, cover: coverUpload };
  const [cropping, setCropping] = useState<{ kind: GroupPictureKind; file: File } | null>(null);
  const [applyError, setApplyError] = useState<Partial<Record<GroupPictureKind, string>>>({});

  const busy = isBusy(avatarUpload.state.status) || isBusy(coverUpload.state.status);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  const setError = (kind: GroupPictureKind, text: string | undefined) =>
    setApplyError((current) => ({ ...current, [kind]: text }));

  // A finished upload is handed to the form; an upload the server no longer has (`MEDIA_NOT_FOUND`) is redone once, silently.
  const apply = async (kind: GroupPictureKind, mediaId: string) => {
    const upload = uploads[kind];
    setError(kind, undefined);
    try {
      await onPicture(kind, mediaId);
      if (resetAfterApply) upload.reset();
      return;
    } catch (error) {
      if (getApiError(error).code !== 'MEDIA_NOT_FOUND') {
        setError(kind, getCodedErrorMessage(error) ?? t('pictures.applyError'));
        return;
      }
    }
    const fresh = await upload.retry();
    if (fresh === null) return;
    try {
      await onPicture(kind, fresh);
      if (resetAfterApply) upload.reset();
    } catch (error) {
      setError(kind, getCodedErrorMessage(error) ?? t('pictures.applyError'));
    }
  };

  const startUpload = async (kind: GroupPictureKind, file: File, area: CropArea) => {
    const mediaId = await uploads[kind].start(file, area);
    if (mediaId !== null) await apply(kind, mediaId);
  };
  const retry = async (kind: GroupPictureKind) => {
    const mediaId = await uploads[kind].retry();
    if (mediaId !== null) await apply(kind, mediaId);
  };

  const field = (kind: GroupPictureKind, currentUrl: string | null) => {
    const upload = uploads[kind];
    const label = t(`pictures.${kind}`);
    const extra = applyError[kind] ?? removeError?.[kind];
    return (
      <div>
        <ImageUploadField
          kind={kind}
          label={label}
          currentUrl={currentUrl}
          previewUrl={upload.previewUrl}
          state={upload.state}
          removed={removed[kind]}
          doneText={doneText}
          onPick={(file) => setCropping({ kind, file })}
          onRemove={() => {
            upload.reset();
            setError(kind, undefined);
            void onRemove(kind);
          }}
          onCancel={() => upload.cancel()}
          onRetry={() => void retry(kind)}
        />
        {extra !== undefined && (
          <p id={`${idPrefix}-${kind}-error`} role="alert" className="mt-1 text-2xs text-text-danger">
            {extra}
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="flex flex-col gap-3.5">
        {field('avatar', avatarUrl)}
        {field('cover', coverUrl)}
      </div>
      <ImageCropDialog
        file={cropping?.file ?? null}
        kind={cropping?.kind ?? 'avatar'}
        label={t(`pictures.${cropping?.kind ?? 'avatar'}`)}
        onCancel={() => setCropping(null)}
        onConfirm={(area) => {
          if (cropping === null) return;
          const { kind, file } = cropping;
          setCropping(null);
          void startUpload(kind, file, area);
        }}
      />
    </>
  );
}
