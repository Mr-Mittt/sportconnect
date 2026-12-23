/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- the draggable crop frame is a pointer-and-keyboard control no native element expresses; the arrow keys are its keyboard path */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  clampFrame,
  frameShare,
  initialFrame,
  MIN_FRAME_SHARE,
  resizeFrame,
  toCropArea,
  frameHeight,
  type CropFrame,
} from '@/shared/lib/cropFrame';
import { CROP_ASPECT, type CropArea, type CropKind } from '@/shared/lib/imageResize';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Slider } from '@/shared/ui/slider';

interface ImageCropDialogProps {
  /** The picked file; null keeps the dialog closed. */
  file: File | null;
  /** Fixes the frame: a square for an avatar or a QR, 3:1 for a cover. */
  kind: CropKind;
  /** "Avatar" / "Cover", named in the title and the controls. */
  label: string;
  /** The chosen region, in the picture's own pixels. */
  onConfirm: (area: CropArea) => void;
  onCancel: () => void;
}

/** How far the arrow keys move the frame, as a fraction of the picture. */
const KEY_STEP = 0.02;

/**
 * CLIENT-MEDIA-1: the user chooses which part of a picked picture to keep. The picture stays still and a frame of fixed shape
 * (square for an avatar, 3:1 for a cover) moves over it: drag the frame, or focus it and use the arrow keys; the slider
 * resizes it around its center. No rotation (out of scope). Presentational: it only reports the region; the form resizes and
 * uploads it (`useImageUpload.start(file, area)`).
 */
export function ImageCropDialog({ file, kind, label, onConfirm, onCancel }: ImageCropDialogProps) {
  const { t } = useTranslation('sharedComponents');
  return (
    <Dialog open={file !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-[32rem]">
        <DialogHeader title={t('imageCrop.title', { label })} className="border-hairline-b border-border px-4 py-3" />
        {/* The content unmounts when the dialog closes, so every open starts from a fresh frame. */}
        {file !== null && <CropBody file={file} kind={kind} onConfirm={onConfirm} onCancel={onCancel} />}
      </DialogContent>
    </Dialog>
  );
}

function CropBody({ file, kind, onConfirm, onCancel }: Omit<ImageCropDialogProps, 'file' | 'label'> & { file: File }) {
  const { t } = useTranslation('sharedComponents');
  const aspect = CROP_ASPECT[kind];
  const [source, setSource] = useState<string | null>(null);
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ pointerX: number; pointerY: number; frame: CropFrame } | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [frame, setFrame] = useState<CropFrame | null>(null);
  // The picture's size at zoom 1 (fitted to the stage); zooming scales the picture from it, the frame keeps its size on screen.
  const [base, setBase] = useState<{ width: number; height: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const recenter = useRef(false);

  // Created and revoked in the same effect: React's development double-run (mount, cleanup, mount) would otherwise revoke a
  // URL created during render and leave the picture broken, so no frame ever appeared.
  useEffect(() => {
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the object URL is an external resource, owned by this effect
    setSource(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function onLoad() {
    const element = image.current;
    if (element === null || element.naturalWidth < 1 || element.naturalHeight < 1) return;
    const natural = { width: element.naturalWidth, height: element.naturalHeight };
    setSize(natural);
    setBase({ width: element.offsetWidth || natural.width, height: element.offsetHeight || natural.height });
    setFrame(initialFrame(natural.width, natural.height, aspect));
  }

  function move(next: CropFrame) {
    if (size !== null) setFrame(clampFrame(next, size.width, size.height, aspect));
  }

  // After a zoom, bring the frame back to the middle of the stage; after a drag, only scroll as far as keeps it in view.
  useLayoutEffect(() => {
    const box = stage.current;
    if (box === null || frame === null || size === null || base === null) return;
    const zoomNow = 1 / frameShare(frame, size.width, size.height, aspect);
    const imageWidth = base.width * zoomNow;
    const imageHeight = base.height * zoomNow;
    const h = frameHeight(frame, size.width, size.height, aspect);
    const left = frame.x * imageWidth;
    const top = frame.y * imageHeight;
    const width = frame.w * imageWidth;
    const height = h * imageHeight;
    if (recenter.current) {
      recenter.current = false;
      box.scrollLeft = left + width / 2 - box.clientWidth / 2;
      box.scrollTop = top + height / 2 - box.clientHeight / 2;
      return;
    }
    if (left < box.scrollLeft) box.scrollLeft = left;
    else if (left + width > box.scrollLeft + box.clientWidth) box.scrollLeft = left + width - box.clientWidth;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + height > box.scrollTop + box.clientHeight) box.scrollTop = top + height - box.clientHeight;
  }, [frame, size, base, aspect]);

  const zoom = size !== null && frame !== null ? 1 / frameShare(frame, size.width, size.height, aspect) : 1;

  const frameBox =
    size !== null && frame !== null
      ? { ...frame, h: frameHeight(frame, size.width, size.height, aspect) }
      : null;

  return (
    <>
      <div className="flex flex-col gap-3 px-4 py-3.5">
        <div ref={stage} className="max-h-72 overflow-auto rounded-lg bg-surface-1" data-testid="crop-stage">
          <div className="relative mx-auto w-fit" data-testid="crop-frame">
            <img
              ref={image}
              src={source ?? undefined}
              alt=""
              onLoad={onLoad}
              draggable={false}
              className={base === null ? 'block max-h-72 max-w-full select-none' : 'block max-h-none max-w-none select-none'}
              style={base === null ? undefined : { width: base.width * zoom, height: base.height * zoom }}
              data-testid="crop-image"
            />
            {frameBox !== null && (
              <div
                role="group"
                tabIndex={0}
                aria-label={t('imageCrop.frame')}
                data-testid="crop-selection"
                className={
                  'absolute cursor-move touch-none border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent' +
                  (kind === 'avatar' ? ' rounded-full' : '')
                }
                style={{
                  left: `${frameBox.x * 100}%`,
                  top: `${frameBox.y * 100}%`,
                  width: `${frameBox.w * 100}%`,
                  height: `${frameBox.h * 100}%`,
                }}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current = { pointerX: event.clientX, pointerY: event.clientY, frame: frame as CropFrame };
                }}
                onPointerMove={(event) => {
                  const start = drag.current;
                  const box = image.current?.getBoundingClientRect();
                  if (start === null || box === undefined || box.width === 0) return;
                  move({
                    ...start.frame,
                    x: start.frame.x + (event.clientX - start.pointerX) / box.width,
                    y: start.frame.y + (event.clientY - start.pointerY) / box.height,
                  });
                }}
                onPointerUp={() => {
                  drag.current = null;
                }}
                onPointerCancel={() => {
                  drag.current = null;
                }}
                onKeyDown={(event) => {
                  const dx = event.key === 'ArrowLeft' ? -KEY_STEP : event.key === 'ArrowRight' ? KEY_STEP : 0;
                  const dy = event.key === 'ArrowUp' ? -KEY_STEP : event.key === 'ArrowDown' ? KEY_STEP : 0;
                  if (dx === 0 && dy === 0) return;
                  event.preventDefault();
                  move({ ...(frame as CropFrame), x: (frame as CropFrame).x + dx, y: (frame as CropFrame).y + dy });
                }}
              >
                {kind === 'cover' && (
                  // Where the profile header puts the avatar (120 px wide on a 640 px card, a third of it below the cover):
                  // a dashed circle, so the cover can be positioned around it. Proportions of the frame, not pixels.
                  <span
                    aria-hidden="true"
                    data-testid="crop-avatar-guide"
                    className="pointer-events-none absolute aspect-square rounded-full border-2 border-dashed border-white/90 bg-white/15"
                    style={{ left: '1.7%', top: '62.5%', width: '18.75%' }}
                  />
                )}
              </div>
            )}
          </div>
        </div>
        <Slider
          id="image-crop-size"
          aria-label={t('imageCrop.size')}
          min={1}
          max={1 / MIN_FRAME_SHARE}
          step={0.05}
          // Zoom: 1x is the largest frame (the whole picture along its short side); 4x is a quarter-size frame.
          value={zoom}
          onValueChange={(value) => {
            recenter.current = true;
            if (size !== null && frame !== null) setFrame(resizeFrame(frame, 1 / value, size.width, size.height, aspect));
          }}
          valueText={`${Math.round(zoom * 100)}%`}
        />
        <p className="text-2sm text-text-muted">{kind === 'cover' ? t('imageCrop.hintCover') : kind === 'qr' ? t('imageCrop.hintQr') : t('imageCrop.hint')}</p>
      </div>
      <div className="border-hairline-t flex justify-end gap-2 border-border px-4 py-3">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('imageCrop.cancel')}
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={size === null || frame === null}
          onClick={() =>
            size !== null && frame !== null && onConfirm(toCropArea(frame, size.width, size.height, aspect))
          }
        >
          {t('imageCrop.confirm')}
        </Button>
      </div>
    </>
  );
}
