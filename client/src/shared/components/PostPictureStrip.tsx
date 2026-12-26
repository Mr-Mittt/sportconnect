import { useTranslation } from 'react-i18next';
import type { PostPictureDraft } from '@/shared/hooks/usePostPictureDraft';
import type { MediaPurpose } from '@/shared/types/media';
import { PostPictureSlot } from './PostPictureSlot';

interface PostPictureStripProps {
  draft: PostPictureDraft;
  /** The purpose each newly picked picture is uploaded as (see `PostPictureSlot`). */
  purpose: MediaPurpose;
  /** Test seam: pause before the one retry of a busy store. */
  retryDelayMs?: number;
}

/**
 * CLIENT-MEDIA-4: the pictures picked for a post, in the order they will appear, each with its own upload progress. Renders
 * nothing when no picture was picked. The draft owns the list; every slot uploads its own file and reports back.
 */
export function PostPictureStrip({ draft, purpose, retryDelayMs }: PostPictureStripProps) {
  const { t } = useTranslation('sharedComponents');
  if (draft.items.length === 0) return null;
  return (
    <ul aria-label={t('postPictures.listLabel')} className="mt-2 flex gap-2 overflow-x-auto pb-1">
      {draft.items.map((item, index) => (
        <StripSlot
          key={item.key}
          draft={draft}
          itemKey={item.key}
          file={item.file}
          active={item.report.status !== 'queued'}
          releaseUnused={item.releaseUnused}
          index={index}
          purpose={purpose}
          retryDelayMs={retryDelayMs}
        />
      ))}
    </ul>
  );
}

interface StripSlotProps {
  draft: PostPictureDraft;
  itemKey: string;
  file: File;
  active: boolean;
  releaseUnused?: boolean;
  index: number;
  purpose: MediaPurpose;
  retryDelayMs?: number;
}

function StripSlot({ draft, itemKey, file, active, releaseUnused, index, purpose, retryDelayMs }: StripSlotProps) {
  const { report, remove, move } = draft;
  return (
    <PostPictureSlot
      position={index + 1}
      itemKey={itemKey}
      file={file}
      active={active}
      releaseUnused={releaseUnused}
      purpose={purpose}
      retryDelayMs={retryDelayMs}
      onReport={report}
      onRemove={() => remove(itemKey)}
      onMove={(delta) => move(itemKey, delta)}
      canMoveEarlier={index > 0}
      canMoveLater={index < draft.items.length - 1}
    />
  );
}
