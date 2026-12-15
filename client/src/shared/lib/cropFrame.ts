import type { CropArea } from './imageResize';

/**
 * CLIENT-MEDIA-1: the geometry of the crop frame, in fractions of the picture (0 to 1), so it does not depend on how big
 * the picture is drawn. The picture stays still; the frame moves and resizes over it.
 */
export interface CropFrame {
  /** Left edge, as a fraction of the picture's width. */
  x: number;
  /** Top edge, as a fraction of the picture's height. */
  y: number;
  /** Width, as a fraction of the picture's width. */
  w: number;
}

/** The smallest frame is this share of the largest one that fits (zoom 4x). */
export const MIN_FRAME_SHARE = 0.25;

/** The widest frame of the given shape that fits the picture, as a fraction of its width. */
export function maxFrameWidth(imageWidth: number, imageHeight: number, aspect: number): number {
  return Math.min(1, (imageHeight * aspect) / imageWidth);
}

/** Height of a frame (fraction of the picture's height) from its width. */
export function frameHeight(frame: CropFrame, imageWidth: number, imageHeight: number, aspect: number): number {
  return (frame.w * imageWidth) / aspect / imageHeight;
}

/** The largest frame, centered. */
export function initialFrame(imageWidth: number, imageHeight: number, aspect: number): CropFrame {
  const w = maxFrameWidth(imageWidth, imageHeight, aspect);
  const h = frameHeight({ x: 0, y: 0, w }, imageWidth, imageHeight, aspect);
  return { x: (1 - w) / 2, y: (1 - h) / 2, w };
}

/** Keeps the frame wholly inside the picture. */
export function clampFrame(frame: CropFrame, imageWidth: number, imageHeight: number, aspect: number): CropFrame {
  const h = frameHeight(frame, imageWidth, imageHeight, aspect);
  return {
    w: frame.w,
    x: Math.min(Math.max(0, frame.x), 1 - frame.w),
    y: Math.min(Math.max(0, frame.y), 1 - h),
  };
}

/** Resizes around the frame's center (the slider), then keeps it inside. `share` is 1 for the largest frame, down to `MIN_FRAME_SHARE`. */
export function resizeFrame(
  frame: CropFrame,
  share: number,
  imageWidth: number,
  imageHeight: number,
  aspect: number,
): CropFrame {
  const w = maxFrameWidth(imageWidth, imageHeight, aspect) * Math.min(1, Math.max(MIN_FRAME_SHARE, share));
  const before = frameHeight(frame, imageWidth, imageHeight, aspect);
  const after = frameHeight({ ...frame, w }, imageWidth, imageHeight, aspect);
  const centerX = frame.x + frame.w / 2;
  const centerY = frame.y + before / 2;
  return clampFrame({ w, x: centerX - w / 2, y: centerY - after / 2 }, imageWidth, imageHeight, aspect);
}

/** The frame's share of the largest one (the inverse of `resizeFrame`'s `share`). */
export function frameShare(frame: CropFrame, imageWidth: number, imageHeight: number, aspect: number): number {
  return frame.w / maxFrameWidth(imageWidth, imageHeight, aspect);
}

/** The region of the picture the frame covers, in the picture's own pixels. */
export function toCropArea(frame: CropFrame, imageWidth: number, imageHeight: number, aspect: number): CropArea {
  return {
    x: frame.x * imageWidth,
    y: frame.y * imageHeight,
    width: frame.w * imageWidth,
    height: frameHeight(frame, imageWidth, imageHeight, aspect) * imageHeight,
  };
}
