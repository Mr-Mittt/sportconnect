import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePostPictureRefresh } from '@/features/feed/hooks/usePostPictureRefresh';
import type { PostMedia } from '@/features/feed/types';
import { cn } from '@/shared/lib/utils';
import { PostPictureViewer } from './PostPictureViewer';

/** More than this many pictures: the last tile shows "+N" for the rest (the viewer still shows all of them). */
const MAX_TILES = 4;

interface PostPictureGridProps {
  media: PostMedia[];
}

/**
 * CLIENT-MEDIA-4: the pictures of a post on its card: one wide picture, two to four in a grid, five or more as four tiles with
 * "+N" on the last. A tile shows the thumbnail (the full picture when the server sent no thumbnail); a click opens the viewer
 * at that picture. Renders nothing for a post without pictures, including one whose pictures the server left out because the
 * reader is not a friend (that is normal, not an error). A picture whose signed URL expired triggers one refetch of the feed.
 * Video rows (a legacy `mediaType`) are not drawn.
 */
export function PostPictureGrid({ media }: PostPictureGridProps) {
  const { t } = useTranslation('sharedComponents');
  const refresh = usePostPictureRefresh();
  const [open, setOpen] = useState<number | null>(null);
  const pictures = media.filter((item) => item.mediaType === 'image');
  if (pictures.length === 0) return null;

  const shown = pictures.slice(0, MAX_TILES);
  const hidden = pictures.length - shown.length;
  const single = pictures.length === 1;

  return (
    <>
      <ul
        aria-label={t('postPictures.gridLabel', { count: pictures.length })}
        className={cn('my-2 grid gap-1', single ? 'grid-cols-1' : 'grid-cols-2')}
      >
        {shown.map((picture, index) => (
          <li
            key={picture.id}
            className="relative overflow-hidden rounded-lg border-hairline border-border bg-surface-1"
          >
            <button
              type="button"
              onClick={() => setOpen(index)}
              aria-label={t('postPictures.open', { position: index + 1, total: pictures.length })}
              className={cn(
                'block w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent',
                single ? 'aspect-[4/3]' : 'aspect-square',
              )}
            >
              <img
                src={picture.thumbnailUrl ?? picture.mediaUrl}
                alt=""
                loading="lazy"
                onError={() => refresh.onError(picture.id)}
                onLoad={() => refresh.onLoad(picture.id)}
                className="size-full object-cover"
              />
              {hidden > 0 && index === shown.length - 1 && (
                <span className="absolute inset-0 flex items-center justify-center bg-surface-1/70 text-lg font-medium text-text-primary">
                  {t('postPictures.more', { count: hidden })}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <PostPictureViewer pictures={pictures} index={open} onIndexChange={setOpen} />
    </>
  );
}
