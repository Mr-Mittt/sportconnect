import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRemoveGroupPicture } from '@/features/feed/hooks/useRemoveGroupPicture';
import { useSetGroupPicture } from '@/features/feed/hooks/useSetGroupPicture';
import type { GroupPictureKind } from '@/features/feed/types';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { GroupPictureFields } from './GroupPictureFields';

interface GroupPicturesSectionProps {
  groupId: number;
  avatarUrl: string | null;
  coverUrl: string | null;
}

/**
 * CLIENT-MEDIA-2: the owner/admin's pictures in the Settings tab's General section. No Save button (owner decision at pickup,
 * like the Privacy switch): a finished upload is applied at once with `PUT /groups/{id}/avatar|cover`, Remove with `DELETE`.
 * The caller renders it only for an owner or admin; the server refuses anyone else.
 */
export function GroupPicturesSection({ groupId, avatarUrl, coverUrl }: GroupPicturesSectionProps) {
  const { t } = useTranslation('groups');
  const setPicture = useSetGroupPicture();
  const removePicture = useRemoveGroupPicture();
  const [removed, setRemoved] = useState<Record<GroupPictureKind, boolean>>({ avatar: false, cover: false });
  const [removeError, setRemoveError] = useState<Partial<Record<GroupPictureKind, string>>>({});

  return (
    <div>
      <div className="mb-2 text-2sm font-medium text-text-primary">{t('pictures.settingsTitle')}</div>
      <GroupPictureFields
        idPrefix="group-settings"
        avatarUrl={avatarUrl}
        coverUrl={coverUrl}
        removed={removed}
        resetAfterApply
        removeError={removeError}
        onPicture={async (kind, mediaId) => {
          await setPicture.mutateAsync({ groupId, kind, mediaId });
          setRemoved((current) => ({ ...current, [kind]: false }));
          setRemoveError((current) => ({ ...current, [kind]: undefined }));
        }}
        onRemove={async (kind) => {
          setRemoved((current) => ({ ...current, [kind]: true }));
          setRemoveError((current) => ({ ...current, [kind]: undefined }));
          try {
            await removePicture.mutateAsync({ groupId, kind });
          } catch (error) {
            setRemoved((current) => ({ ...current, [kind]: false }));
            setRemoveError((current) => ({ ...current, [kind]: getCodedErrorMessage(error) ?? t('pictures.removeError') }));
          }
        }}
      />
    </div>
  );
}
