import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PostMedia } from '@/features/feed/types';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';

interface PostPictureViewerProps {
  /** The post's pictures (images only), in display order. */
  pictures: PostMedia[];
  /** Index of the picture shown, or `null` when the viewer is closed. */
  index: number | null;
  onIndexChange: (next: number | null) => void;
}

/** A horizontal touch move of at least this many pixels, mostly sideways, is a swipe. */
const SWIPE_MIN_PX = 50;

/** The frame is never smaller than this, so a tiny or still-loading picture leaves room for the buttons. */
const MIN_FRAME = { width: 256, height: 192 };

/**
 * The largest width and height among the pictures, in pixels, measured in the browser (the server does not send sizes): every
 * picture is loaded once while the viewer is open, and the figures grow as each one arrives. `null` until the first one loads.
 */
function useLargestPicture(
  urls: string[],
  active: boolean,
): { width: number; height: number } | null {
  // The figures are kept with the list they were measured for, so another post's pictures never count.
  const [measured, setMeasured] = useState<{ key: string; width: number; height: number } | null>(
    null,
  );
  const key = urls.join('\n');
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    for (const url of key.split('\n')) {
      const image = new Image();
      image.onload = () => {
        if (cancelled) return;
        setMeasured((current) => {
          const same = current?.key === key ? current : null;
          return {
            key,
            width: Math.max(same?.width ?? 0, image.naturalWidth),
            height: Math.max(same?.height ?? 0, image.naturalHeight),
          };
        });
      };
      image.src = url;
    }
    return () => {
      cancelled = true;
    };
  }, [key, active]);
  return measured !== null && measured.key === key ? measured : null;
}

/**
 * CLIENT-MEDIA-4: the full-size view of a post's picture: a dialog with the picture, "n/total" as its title, and, when there is
 * more than one picture, previous / next buttons centered on the left and right edges of the picture and the Left / Right arrow
 * keys, or a swipe left / right on a touch screen. Controlled (the grid owns the index); closing sets the index to `null`. No zoom, no gestures.
 */
export function PostPictureViewer({ pictures, index, onIndexChange }: PostPictureViewerProps) {
  const { t } = useTranslation('sharedComponents');
  const open = index !== null && pictures[index] !== undefined;
  const picture = index !== null ? pictures[index] : undefined;
  const total = pictures.length;
  const position = (index ?? 0) + 1;
  const canStep = total > 1 && index !== null;

  const largest = useLargestPicture(
    pictures.map((item) => item.mediaUrl),
    open,
  );
  // One fixed frame for every picture of the post (the widest by the tallest), capped to the screen: stepping never resizes it.
  const frameStyle = {
    width: `min(${Math.max(largest?.width ?? 0, MIN_FRAME.width)}px, calc(100vw - 4rem), 44rem)`,
    height: `min(${Math.max(largest?.height ?? 0, MIN_FRAME.height)}px, 70vh)`,
  };

  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const step = (delta: -1 | 1) => {
    if (index === null) return;
    const next = index + delta;
    if (next >= 0 && next < total) onIndexChange(next);
  };

  // On the window, not on the dialog: stepping to the first or last picture disables the button that was pressed, and a disabled
  // button drops the focus, so a handler on the dialog would stop hearing the arrow keys.
  useEffect(() => {
    if (!open || !canStep) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `step` only reads `index`, `total` and `onIndexChange`, all listed
  }, [open, canStep, index, total, onIndexChange]);

  const sideButton =
    'absolute top-1/2 -translate-y-1/2 rounded-full bg-surface-2/80 disabled:opacity-30';

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onIndexChange(null)}>
      <DialogContent aria-describedby={undefined} centered className="w-fit max-w-3xl p-4">
        <DialogHeader
          title={t('postPictures.viewerTitle', { position, total })}
          className="mb-3 h-8"
        />
        {picture !== undefined && (
          <div
            className="relative mx-auto flex touch-pan-y items-center justify-center"
            style={frameStyle}
            onTouchStart={(event) => {
              const touch = event.touches[0];
              touchStart.current =
                touch === undefined ? null : { x: touch.clientX, y: touch.clientY };
            }}
            onTouchEnd={(event) => {
              const start = touchStart.current;
              const touch = event.changedTouches[0];
              touchStart.current = null;
              if (!canStep || start === null || touch === undefined) return;
              const dx = touch.clientX - start.x;
              const dy = touch.clientY - start.y;
              // Swiping left shows the next picture (the picture follows the finger), right the previous one.
              if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy))
                step(dx < 0 ? 1 : -1);
            }}
          >
            <img
              src={picture.mediaUrl}
              alt={t('postPictures.viewerAlt', { position, total })}
              className="block max-h-full max-w-full object-contain"
            />
            {canStep && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={index === 0}
                  onClick={() => step(-1)}
                  aria-label={t('postPictures.previous')}
                  className={`${sideButton} left-1`}
                >
                  <IconChevronLeft size={16} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={index === total - 1}
                  onClick={() => step(1)}
                  aria-label={t('postPictures.next')}
                  className={`${sideButton} right-1`}
                >
                  <IconChevronRight size={16} aria-hidden="true" />
                </Button>
              </>
            )}
          </div>
        )}
        {/* Same height as the header row above: keeps the picture itself at the exact centre of the screen. */}
        <div aria-hidden="true" className="mt-3 h-8" />
      </DialogContent>
    </Dialog>
  );
}
