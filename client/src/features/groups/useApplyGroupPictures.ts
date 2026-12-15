import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useSetGroupPicture } from '@/features/feed/hooks/useSetGroupPicture';
import type { GroupPictureKind } from '@/features/feed/types';
import type { GroupPicturesDraft } from './components/CreateGroupModal';

/**
 * CLIENT-MEDIA-2: after "Create group" the group exists but has no picture: this applies the ids the form held, avatar then
 * cover, one `PUT` each. A failed one never undoes the group: the group stays without that picture and one toast names what
 * to add again from its Settings (`pictures.partialFailure`). Never rejects.
 */
export function useApplyGroupPictures(): (groupId: number, pictures: GroupPicturesDraft) => Promise<void> {
  const { t } = useTranslation('groups');
  const { mutateAsync } = useSetGroupPicture();
  return async (groupId, pictures) => {
    const wanted: Array<[GroupPictureKind, string]> = [];
    if (pictures.avatarMediaId !== null) wanted.push(['avatar', pictures.avatarMediaId]);
    if (pictures.coverMediaId !== null) wanted.push(['cover', pictures.coverMediaId]);
    const failed: GroupPictureKind[] = [];
    for (const [kind, mediaId] of wanted) {
      try {
        await mutateAsync({ groupId, kind, mediaId });
      } catch {
        failed.push(kind);
      }
    }
    if (failed.length === 0) return;
    const names = failed.length === 2 ? t('pictures.partialBoth') : t(failed[0] === 'avatar' ? 'pictures.partialAvatar' : 'pictures.partialCover');
    toast.error(t('pictures.partialFailure', { pictures: names }));
  };
}
