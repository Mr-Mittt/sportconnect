import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  applyPictureEdits,
  buildProfileUpdatePayload,
  NO_PICTURE_EDIT,
  type PictureEdit,
  toProfileEditDraft,
  type ProfileEditDraft,
  type UpdateProfilePayload,
} from '@/features/profile/profileEditDraft';
import type { UserResponse } from '@/features/profile/types';
import { ImageCropDialog } from '@/shared/components/ImageCropDialog';
import { ImageUploadField } from '@/shared/components/ImageUploadField';
import type { CropArea } from '@/shared/lib/imageResize';
import { useImageUpload } from '@/shared/hooks/useImageUpload';
import { getApiError } from '@/shared/lib/apiError';
import { cn } from '@/shared/lib/utils';
import { Button, POST_BUTTON_DISABLED_OVERRIDE } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserResponse;
  /** May return a promise: a rejection with `MEDIA_NOT_FOUND` makes the modal re-upload its pictures and save once more. */
  onSave: (payload: UpdateProfilePayload) => void | Promise<void>;
  isSaving: boolean;
  errorMessage: string | null;
}

/**
 * PROFILE-5's Edit Profile modal, opened from `ProfileHeader`'s "Edit profile" button.
 * Presentational and controlled, same shape as `AddSportModal`/`CreateGroupModal`: the parent owns
 * `useUpdateMyProfile()` and passes `onSave`/`isSaving`/`errorMessage` down. Resets on every
 * *open* via a changing `key` prop from the parent (avoids a setState-in-effect reset).
 *
 * **ACCOUNT-1:** narrowed to the two "how my profile looks" fields — avatar and cover.
 * **CLIENT-MEDIA-1:** they are uploads now (`ImageUploadField`), sent as `avatarMediaId`/`coverMediaId` or `removeAvatar`/`removeCover`, never a URL.
 * Everything else it used to edit (name, username, bio, country/region/language, contact,
 * personal stats) moved to `AccountSettingsModal`, opened from `TopBar`'s avatar dropdown. It
 * still shares `ProfileEditDraft`/`buildProfileUpdatePayload` with that modal, so a save here
 * only ever contains fields this modal exposes (the rest of the draft can't differ from the
 * server row).
 */
export function EditProfileModal({
  isOpen,
  onClose,
  user,
  onSave,
  isSaving,
  errorMessage,
}: EditProfileModalProps) {
  const { t } = useTranslation('profile');
  const [draft] = useState<ProfileEditDraft>(() => toProfileEditDraft(user));

  const [avatar, setAvatar] = useState<PictureEdit>(NO_PICTURE_EDIT);
  const [cover, setCover] = useState<PictureEdit>(NO_PICTURE_EDIT);
  const avatarUpload = useImageUpload('USER_AVATAR');
  const coverUpload = useImageUpload('USER_COVER');

  const payload = applyPictureEdits(buildProfileUpdatePayload(user, draft), user, avatar, cover);
  const uploading = [avatarUpload.state.status, coverUpload.state.status].some(
    (status) => status === 'resizing' || status === 'uploading' || status === 'confirming',
  );
  const isDirty = Object.keys(payload).length > 0;

  // CLIENT-MEDIA-1: a picked file waits in the crop dialog; only a confirmed region starts the upload.
  const [cropping, setCropping] = useState<{ which: 'avatar' | 'cover'; file: File } | null>(null);
  const startUpload = async (which: 'avatar' | 'cover', file: File, area: CropArea) => {
    const upload = which === 'avatar' ? avatarUpload : coverUpload;
    const setEdit = which === 'avatar' ? setAvatar : setCover;
    setEdit(NO_PICTURE_EDIT);
    const mediaId = await upload.start(file, area);
    if (mediaId !== null) setEdit({ mediaId, removed: false });
  };
  const retry = (upload: typeof avatarUpload, setEdit: (edit: PictureEdit) => void) => async () => {
    const mediaId = await upload.retry();
    if (mediaId !== null) setEdit({ mediaId, removed: false });
  };
  const remove = (upload: typeof avatarUpload, setEdit: (edit: PictureEdit) => void) => () => {
    upload.reset();
    setEdit({ mediaId: null, removed: true });
  };
  // CLIENT-MEDIA-1: a save that fails because the server no longer has an upload (`MEDIA_NOT_FOUND`: swept, or evicted by
  // newer uploads) is retried once, silently, with the kept bytes uploaded again. A second failure shows its error as usual
  // (the parent's mutation error); any other failure is the parent's to show.
  const submit = async () => {
    try {
      await onSave(payload);
      return;
    } catch (error) {
      if (getApiError(error).code !== 'MEDIA_NOT_FOUND') return;
    }
    const fresh = { ...payload };
    if (payload.avatarMediaId !== undefined) {
      const mediaId = await avatarUpload.retry();
      if (mediaId === null) return;
      fresh.avatarMediaId = mediaId;
      setAvatar({ mediaId, removed: false });
    }
    if (payload.coverMediaId !== undefined) {
      const mediaId = await coverUpload.retry();
      if (mediaId === null) return;
      fresh.coverMediaId = mediaId;
      setCover({ mediaId, removed: false });
    }
    try {
      await onSave(fresh);
    } catch {
      // shown by the parent
    }
  };

  const cancel = (upload: typeof avatarUpload) => () => upload.cancel();

  return (
    <>
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[28rem]">
        <DialogHeader title={t('title')} className="border-hairline-b border-border px-4 py-3" />
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="flex flex-1 flex-col gap-3.5 px-4 py-3.5">
            <ImageUploadField
              kind="avatar"
              label={t('field.avatar')}
              currentUrl={user.avatarUrl}
              previewUrl={avatarUpload.previewUrl}
              state={avatarUpload.state}
              removed={avatar.removed}
              onPick={(file) => setCropping({ which: 'avatar', file })}
              onRemove={remove(avatarUpload, setAvatar)}
              onCancel={cancel(avatarUpload)}
              onRetry={() => void retry(avatarUpload, setAvatar)()}
            />
            <ImageUploadField
              kind="cover"
              label={t('field.cover')}
              currentUrl={user.coverUrl}
              previewUrl={coverUpload.previewUrl}
              state={coverUpload.state}
              removed={cover.removed}
              onPick={(file) => setCropping({ which: 'cover', file })}
              onRemove={remove(coverUpload, setCover)}
              onCancel={cancel(coverUpload)}
              onRetry={() => void retry(coverUpload, setCover)()}
            />

            {errorMessage !== null && (
              <p role="alert" className="text-2sm text-text-danger">
                {errorMessage}
              </p>
            )}
          </div>

          <div className="border-hairline-t flex justify-end border-border px-4 py-3">
            <Button
              type="submit"
              variant="primary"
              disabled={!isDirty || isSaving || uploading}
              className={cn('cursor-pointer disabled:cursor-default', POST_BUTTON_DISABLED_OVERRIDE)}
            >
              {isSaving ? t('saving') : t('save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    <ImageCropDialog
        file={cropping?.file ?? null}
        kind={cropping?.which ?? 'avatar'}
        label={cropping?.which === 'cover' ? t('field.cover') : t('field.avatar')}
        onCancel={() => setCropping(null)}
        onConfirm={(area) => {
          if (cropping === null) return;
          const { which, file } = cropping;
          setCropping(null);
          void startUpload(which, file, area);
        }}
      />
    </>
  );
}
