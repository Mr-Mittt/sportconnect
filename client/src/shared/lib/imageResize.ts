import type { MediaPurpose } from '@/shared/types/media';

/**
 * Which shape the picture takes: a square crop (avatar), the whole picture cropped by the user to 3:1 (cover), or a square crop
 * kept at a larger size (qr: the group fund's bank QR, CLIENT-MEDIA-3, 800 px so it still scans after the re-encode), or a
 * picture on a post (post: CLIENT-MEDIA-4, the whole picture, never cropped, longest side 1280 px).
 */
export type ImageKind = 'avatar' | 'cover' | 'qr' | 'post';

/** The kinds the crop dialog handles (all of them: the user always chooses the region). */
export type CropKind = Exclude<ImageKind, 'post'>;

/** The server's file limit (`app.media.max-bytes`); a bigger resized file is refused here before any request. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** A source file bigger than this is refused before decoding: decoding a huge picture costs memory for nothing. */
const MAX_SOURCE_BYTES = 30 * 1024 * 1024;

/** What the server accepts as an upload. */
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/**
 * Longest side of the pictures we upload (CLIENT-MEDIA-2, with server ticket MEDIA-3: avatar 256, cover 1200, one set for the
 * profile and the group). The server keeps its own copy of these numbers (its FULL variants are 256 for an avatar and 1200 x 400
 * for a cover, THUMB 96 and 480 x 160): this file decides what is sent, that one what is stored, and neither reads the other.
 * A cover is cropped to 3:1 in the crop dialog, so 1200 wide is 1200 x 400.
 */
const AVATAR_SIDE = 256;
const COVER_LONGEST_SIDE = 1200;
/** MEDIA-4: the server keeps a QR picture at a longest side of 800, thumb 240; a QR must still scan after the re-encode. */
export const QR_SIDE = 800;
/** MEDIA-5: the server keeps a post picture at a longest side of 1280, thumb 480, never cropped or enlarged. */
export const POST_SIDE = 1280;
const ENCODE_QUALITY = 0.85;

/** The frame the crop dialog shows, as width over height. A cover is 3:1 everywhere it is displayed. */
export const CROP_ASPECT: Record<CropKind, number> = { avatar: 1, cover: 3, qr: 1 };

/** A rectangle of the source picture in its own pixels (what `react-easy-crop` reports as `croppedAreaPixels`). */
export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function imageKindFor(purpose: MediaPurpose): ImageKind {
  if (purpose === 'GROUP_FUND_QR') return 'qr';
  if (purpose === 'POST_PUBLIC' || purpose === 'POST_PRIVATE') return 'post';
  return purpose === 'USER_AVATAR' || purpose === 'GROUP_AVATAR' ? 'avatar' : 'cover';
}

/** The longest side a kind is drawn at (an avatar is square, so its side). */
function longestSideFor(kind: ImageKind): number {
  if (kind === 'avatar') return AVATAR_SIDE;
  if (kind === 'post') return POST_SIDE;
  return kind === 'cover' ? COVER_LONGEST_SIDE : QR_SIDE;
}

/**
 * A failure before any request: the client's own check, carrying the same code the server would answer, so one
 * line of copy (`errors:codes.<code>`) serves both.
 */
export class ImageResizeError extends Error {
  readonly code: 'MEDIA_TYPE_NOT_ALLOWED' | 'MEDIA_TOO_LARGE' | 'MEDIA_INVALID_IMAGE';

  constructor(code: ImageResizeError['code']) {
    super(code);
    this.name = 'ImageResizeError';
    this.code = code;
  }
}

/** Where to read from the source picture and how big to draw it. */
export interface ResizePlan {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dw: number;
  dh: number;
}

/**
 * The geometry only (no canvas): an avatar takes the largest centered square and is drawn at most 256 px; a cover
 * keeps its whole picture and is shrunk so its longest side is at most 1200 px, a QR (cropped square by the user) at most 800 px. A picture is
 * never enlarged.
 */
export function planResize(kind: ImageKind, width: number, height: number, crop?: CropArea): ResizePlan {
  if (crop !== undefined) {
    // The user chose the region: read exactly it (clamped to the picture), drawn at most as large as the kind allows.
    const sx = Math.max(0, Math.min(width - 1, Math.round(crop.x)));
    const sy = Math.max(0, Math.min(height - 1, Math.round(crop.y)));
    const sw = Math.max(1, Math.min(width - sx, Math.round(crop.width)));
    const sh = Math.max(1, Math.min(height - sy, Math.round(crop.height)));
    const limit = longestSideFor(kind);
    const scale = Math.min(1, limit / Math.max(sw, sh));
    return { sx, sy, sw, sh, dw: Math.max(1, Math.round(sw * scale)), dh: Math.max(1, Math.round(sh * scale)) };
  }
  if (kind === 'avatar') {
    const side = Math.min(width, height);
    const out = Math.min(side, AVATAR_SIDE);
    return { sx: Math.floor((width - side) / 2), sy: Math.floor((height - side) / 2), sw: side, sh: side, dw: out, dh: out };
  }
  const scale = Math.min(1, longestSideFor(kind) / Math.max(width, height));
  return { sx: 0, sy: 0, sw: width, sh: height, dw: Math.max(1, Math.round(width * scale)), dh: Math.max(1, Math.round(height * scale)) };
}

/** The result of `resizeImage`: the bytes to upload and what they are. */
export interface ResizedImage {
  blob: Blob;
  /** `image/webp`, or `image/jpeg` where the browser cannot encode WebP. */
  contentType: string;
  width: number;
  height: number;
}

/** The two browser steps, injectable so a test needs no canvas. */
export interface ResizeBackend {
  /** Decodes the file (honoring its EXIF orientation) into something drawable, or throws. */
  decode: (file: File) => Promise<{ width: number; height: number; source: unknown }>;
  /** Draws the planned region at the planned size and encodes it as `type`; `null` when the browser cannot encode that type. */
  encode: (source: unknown, plan: ResizePlan, type: string, quality: number) => Promise<Blob | null>;
}

/** Real browser implementation: `createImageBitmap` (falls back to an `<img>`), a canvas and `toBlob`. */
export const browserResizeBackend: ResizeBackend = {
  async decode(file) {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { width: bitmap.width, height: bitmap.height, source: bitmap };
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight, source: image };
    } finally {
      URL.revokeObjectURL(url);
    }
  },
  encode(source, plan, type, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = plan.dw;
    canvas.height = plan.dh;
    const context = canvas.getContext('2d');
    if (context === null) return Promise.resolve(null);
    context.drawImage(source as CanvasImageSource, plan.sx, plan.sy, plan.sw, plan.sh, 0, 0, plan.dw, plan.dh);
    return new Promise((resolve) => {
      // A browser that cannot encode `type` silently hands back a PNG: the caller checks `blob.type`.
      canvas.toBlob((blob) => resolve(blob), type, quality);
    });
  },
};

/**
 * CLIENT-MEDIA-1: turns a picked file into the bytes to upload. Checks the type and size first (the server's own
 * rules, so the user is told before anything is sent), crops or fits per `kind`, encodes WebP at 0.85 and falls back
 * to JPEG where the browser cannot. With `crop` (CLIENT-MEDIA-1's crop dialog) it reads exactly that region instead of the default centered one. The server re-encodes everything anyway; this step only keeps phone photos (often
 * 5 to 12 MB) under the limit and the upload small.
 *
 * @throws ImageResizeError `MEDIA_TYPE_NOT_ALLOWED`, `MEDIA_TOO_LARGE`, or `MEDIA_INVALID_IMAGE` (not decodable)
 */
export async function resizeImage(
  file: File,
  kind: ImageKind,
  backend: ResizeBackend = browserResizeBackend,
  crop?: CropArea,
): Promise<ResizedImage> {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new ImageResizeError('MEDIA_TYPE_NOT_ALLOWED');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new ImageResizeError('MEDIA_TOO_LARGE');
  }
  let decoded: Awaited<ReturnType<ResizeBackend['decode']>>;
  try {
    decoded = await backend.decode(file);
  } catch {
    throw new ImageResizeError('MEDIA_INVALID_IMAGE');
  }
  if (decoded.width < 1 || decoded.height < 1) {
    throw new ImageResizeError('MEDIA_INVALID_IMAGE');
  }
  const plan = planResize(kind, decoded.width, decoded.height, crop);
  let blob = await backend.encode(decoded.source, plan, 'image/webp', ENCODE_QUALITY);
  if (blob === null || blob.type !== 'image/webp') {
    blob = await backend.encode(decoded.source, plan, 'image/jpeg', ENCODE_QUALITY);
  }
  if (blob === null) {
    throw new ImageResizeError('MEDIA_INVALID_IMAGE');
  }
  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new ImageResizeError('MEDIA_TOO_LARGE');
  }
  return { blob, contentType: blob.type, width: plan.dw, height: plan.dh };
}
