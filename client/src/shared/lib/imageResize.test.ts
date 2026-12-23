import { describe, expect, it, vi } from 'vitest';
import { ImageResizeError, MAX_UPLOAD_BYTES, imageKindFor, planResize, resizeImage, type ResizeBackend } from './imageResize';

function file(type = 'image/png', size = 10): File {
  return new File([new Uint8Array(size)], 'p', { type });
}

function backend(width: number, height: number, encoded: (type: string) => Blob | null): ResizeBackend {
  return {
    decode: vi.fn(async () => ({ width, height, source: {} })),
    encode: vi.fn(async (_s, _p, type) => encoded(type)),
  };
}

describe('planResize', () => {
  it('crops the avatar to the centered square and caps it at 256', () => {
    expect(planResize('avatar', 4000, 3000)).toEqual({ sx: 500, sy: 0, sw: 3000, sh: 3000, dw: 256, dh: 256 });
  });

  it('never enlarges a small avatar', () => {
    expect(planResize('avatar', 200, 300)).toMatchObject({ sx: 0, sy: 50, sw: 200, sh: 200, dw: 200, dh: 200 });
  });

  it('fits a cover within 1200 on the long side without cropping', () => {
    expect(planResize('cover', 4000, 2000)).toEqual({ sx: 0, sy: 0, sw: 4000, sh: 2000, dw: 1200, dh: 600 });
  });

  it('leaves a small cover as it is', () => {
    expect(planResize('cover', 800, 400)).toMatchObject({ dw: 800, dh: 400 });
  });
});

describe('imageKindFor', () => {
  it.each([
    ['USER_AVATAR', 'avatar'],
    ['GROUP_AVATAR', 'avatar'],
    ['USER_COVER', 'cover'],
    ['GROUP_COVER', 'cover'],
    ['GROUP_FUND_QR', 'fit'],
  ] as const)('%s is a %s picture', (purpose, kind) => {
    expect(imageKindFor(purpose)).toBe(kind);
  });
});

describe('planResize for a fit picture (the fund QR)', () => {
  it('keeps the whole wide picture and shrinks its longest side to 800, never cropping', () => {
    expect(planResize('fit', 3000, 1500)).toEqual({ sx: 0, sy: 0, sw: 3000, sh: 1500, dw: 800, dh: 400 });
  });

  it('keeps the whole tall picture and shrinks its longest side to 800', () => {
    expect(planResize('fit', 1200, 2400)).toEqual({ sx: 0, sy: 0, sw: 1200, sh: 2400, dw: 400, dh: 800 });
  });

  it('never enlarges a small picture', () => {
    expect(planResize('fit', 300, 300)).toEqual({ sx: 0, sy: 0, sw: 300, sh: 300, dw: 300, dh: 300 });
  });

  it('is not the cover size: 1000 px wide is 800, not 1000', () => {
    expect(planResize('fit', 1000, 500)).toMatchObject({ dw: 800, dh: 400 });
  });
});

describe('resizeImage for a fit picture', () => {
  it('draws the whole picture at the fit size', async () => {
    const b = backend(2000, 1000, () => new Blob(['x'], { type: 'image/webp' }));
    const result = await resizeImage(file(), 'fit', b);
    expect(result.width).toBe(800);
    expect(result.height).toBe(400);
  });
});

describe('planResize with a chosen crop', () => {
  it('reads exactly the chosen region and caps an avatar at 256', () => {
    expect(planResize('avatar', 4000, 3000, { x: 100, y: 200, width: 1000, height: 1000 })).toEqual({
      sx: 100, sy: 200, sw: 1000, sh: 1000, dw: 256, dh: 256,
    });
  });

  it('keeps the 3:1 shape of a cover crop and caps it at 1200 wide (1200 x 400)', () => {
    expect(planResize('cover', 4000, 3000, { x: 0, y: 0, width: 3200, height: 1066 })).toEqual({
      sx: 0, sy: 0, sw: 3200, sh: 1066, dw: 1200, dh: 400,
    });
  });

  it('clamps a region that spills over the picture', () => {
    expect(planResize('cover', 1000, 600, { x: 900, y: 500, width: 500, height: 500 })).toMatchObject({ sx: 900, sy: 500, sw: 100, sh: 100 });
  });
});

describe('resizeImage', () => {
  it('encodes WebP when the browser can', async () => {
    const result = await resizeImage(file(), 'avatar', backend(1000, 1000, (t) => new Blob(['x'], { type: t })));
    expect(result).toMatchObject({ contentType: 'image/webp', width: 256, height: 256 });
  });

  it('falls back to JPEG when WebP comes back as another type', async () => {
    const result = await resizeImage(
      file(),
      'cover',
      backend(1000, 500, (t) => new Blob(['x'], { type: t === 'image/webp' ? 'image/png' : t })),
    );
    expect(result.contentType).toBe('image/jpeg');
  });

  it('refuses a type the server does not accept, before decoding', async () => {
    const b = backend(10, 10, () => null);
    await expect(resizeImage(file('image/gif'), 'avatar', b)).rejects.toMatchObject({ code: 'MEDIA_TYPE_NOT_ALLOWED' });
    expect(b.decode).not.toHaveBeenCalled();
  });

  it('refuses a file that cannot be decoded', async () => {
    const b: ResizeBackend = { decode: vi.fn().mockRejectedValue(new Error('bad')), encode: vi.fn() };
    await expect(resizeImage(file(), 'avatar', b)).rejects.toBeInstanceOf(ImageResizeError);
    await expect(resizeImage(file(), 'avatar', b)).rejects.toMatchObject({ code: 'MEDIA_INVALID_IMAGE' });
  });

  it('refuses a resized file over the 5 MB limit', async () => {
    const big = new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)], { type: 'image/webp' });
    await expect(resizeImage(file(), 'cover', backend(100, 100, () => big))).rejects.toMatchObject({ code: 'MEDIA_TOO_LARGE' });
  });
});
