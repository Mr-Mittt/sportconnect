import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resizeImage } from '@/shared/lib/imageResize';
import { putToStorage, StorageUploadError } from '@/shared/lib/putToStorage';
import { useImageUpload } from './useImageUpload';

const { postMock } = vi.hoisted(() => ({ postMock: vi.fn() }));
vi.mock('@/app/apiClient', () => ({ apiClient: { post: postMock } }));
vi.mock('@/shared/lib/putToStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/lib/putToStorage')>()),
  putToStorage: vi.fn(async () => undefined),
}));
vi.mock('@/shared/lib/imageResize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/lib/imageResize')>()),
  resizeImage: vi.fn(async () => ({ blob: new Blob(['x'], { type: 'image/webp' }), contentType: 'image/webp', width: 8, height: 8 })),
}));

const put = vi.mocked(putToStorage);
const picked = new File(['x'], 'a.png', { type: 'image/png' });

function fail(status: number, errorCode: string) {
  return Object.assign(new Error('x'), {
    isAxiosError: true,
    response: { status, data: { success: false, message: 'x', errorCode, data: null } },
  });
}
const slot = (id: string) => ({
  data: { data: { mediaId: id, uploadUrl: `/u/${id}`, headers: {}, expiresAt: new Date(Date.now() + 600_000).toISOString() } },
});
const confirmed = (id: string) => ({ data: { data: { mediaId: id, status: 'READY', width: 8, height: 8 } } });

/** Routes by url so each test only lists the answers that differ. */
function script(confirms: Array<unknown | Error>) {
  let slots = 0;
  const queue = [...confirms];
  postMock.mockImplementation(async (url: string) => {
    if (url === '/media/upload-url') return slot(`m${++slots}`);
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return next;
  });
}

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:p'), revokeObjectURL: vi.fn() }));
  postMock.mockReset();
  put.mockReset();
  put.mockResolvedValue(undefined);
});

describe('useImageUpload', () => {
  it('goes idle to done and returns the confirmed mediaId', async () => {
    script([confirmed('m1')]);
    const { result } = renderHook(() => useImageUpload('USER_AVATAR', 0));
    expect(result.current.state.status).toBe('idle');

    let id: string | null = null;
    await act(async () => {
      id = await result.current.start(picked);
    });

    expect(id).toBe('m1');
    expect(result.current.state).toEqual({ status: 'done', mediaId: 'm1' });
    expect(result.current.previewUrl).toBe('blob:p');
    expect(postMock).toHaveBeenCalledWith('/media/upload-url', { purpose: 'USER_AVATAR', contentType: 'image/webp', sizeBytes: 1 }, expect.anything());
  });

  it('resizes a fund QR as a square crop (qr) and asks for the GROUP_FUND_QR purpose', async () => {
    script([confirmed('m1')]);
    const { result } = renderHook(() => useImageUpload('GROUP_FUND_QR', 0));

    await act(async () => {
      await result.current.start(picked, { x: 1, y: 2, width: 300, height: 300 });
    });

    expect(vi.mocked(resizeImage)).toHaveBeenLastCalledWith(picked, 'qr', undefined, { x: 1, y: 2, width: 300, height: 300 });
    expect(postMock).toHaveBeenCalledWith('/media/upload-url', expect.objectContaining({ purpose: 'GROUP_FUND_QR' }), expect.anything());
    expect(result.current.state).toEqual({ status: 'done', mediaId: 'm1' });
  });

  it('silently asks for a new slot and re-uploads once on MEDIA_EXPIRED', async () => {
    script([fail(409, 'MEDIA_EXPIRED'), confirmed('m2')]);
    const { result } = renderHook(() => useImageUpload('USER_COVER', 0));

    await act(async () => {
      await result.current.start(picked);
    });

    expect(result.current.state).toEqual({ status: 'done', mediaId: 'm2' });
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('asks to release the unused uploads only with the first upload URL, and never again on a restart after an expiry', async () => {
    script([fail(409, 'MEDIA_EXPIRED'), confirmed('m2')]);
    const { result } = renderHook(() => useImageUpload('POST_PUBLIC', 0));

    await act(async () => {
      await result.current.start(picked, undefined, { releaseUnused: true });
    });

    const bodies = postMock.mock.calls.filter(([url]) => url === '/media/upload-url').map(([, body]) => body);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatchObject({ releaseUnused: true });
    expect(bodies[1]).not.toHaveProperty('releaseUnused');
  });

  it('sends no clean-up flag unless asked', async () => {
    script([confirmed('m1')]);
    const { result } = renderHook(() => useImageUpload('POST_PUBLIC', 0));
    await act(async () => {
      await result.current.start(picked);
    });
    expect(postMock.mock.calls.find(([url]) => url === '/media/upload-url')?.[1]).not.toHaveProperty('releaseUnused');
  });

  it('shows the error when the second try also fails', async () => {
    script([fail(409, 'MEDIA_EXPIRED'), fail(409, 'MEDIA_EXPIRED')]);
    const { result } = renderHook(() => useImageUpload('USER_COVER', 0));

    await act(async () => {
      await result.current.start(picked);
    });

    expect(result.current.state).toEqual({ status: 'failed', errorCode: 'MEDIA_EXPIRED' });
  });

  it('puts the bytes to the same URL again on MEDIA_NOT_UPLOADED while it is valid', async () => {
    script([fail(400, 'MEDIA_NOT_UPLOADED'), confirmed('m1')]);
    const { result } = renderHook(() => useImageUpload('USER_AVATAR', 0));

    await act(async () => {
      await result.current.start(picked);
    });

    expect(result.current.state.status).toBe('done');
    expect(put.mock.calls.map((call) => call[0])).toEqual(['/u/m1', '/u/m1']);
  });

  it('waits and confirms again, without a second PUT, on MEDIA_BUSY', async () => {
    script([fail(503, 'MEDIA_BUSY'), confirmed('m1')]);
    const { result } = renderHook(() => useImageUpload('USER_AVATAR', 0));

    await act(async () => {
      await result.current.start(picked);
    });

    expect(result.current.state.status).toBe('done');
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('fails with MEDIA_UPLOAD_FAILED when the PUT does not land, and retry reuses the kept bytes', async () => {
    script([confirmed('m1')]);
    put.mockRejectedValueOnce(new StorageUploadError(null));
    const { result } = renderHook(() => useImageUpload('USER_AVATAR', 0));

    await act(async () => {
      await result.current.start(picked);
    });
    expect(result.current.state).toEqual({ status: 'failed', errorCode: 'MEDIA_UPLOAD_FAILED' });

    let id: string | null = null;
    await act(async () => {
      id = await result.current.retry();
    });
    expect(id).not.toBeNull();
    expect(result.current.state.status).toBe('done');
  });

  it('cancel goes back to idle and drops the result of the upload in flight', async () => {
    let release: (value: unknown) => void = () => {};
    postMock.mockImplementation(async (url: string) => {
      if (url === '/media/upload-url') return slot('m1');
      return new Promise((resolve) => (release = resolve));
    });
    const { result } = renderHook(() => useImageUpload('USER_AVATAR', 0));

    let pending: Promise<string | null> = Promise.resolve(null);
    await act(async () => {
      pending = result.current.start(picked);
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(result.current.state.status).toBe('confirming'));
    act(() => result.current.cancel());
    release(confirmed('m1'));
    await act(async () => {
      expect(await pending).toBeNull();
    });

    expect(result.current.state).toEqual({ status: 'idle' });
    expect(result.current.previewUrl).toBeNull();
  });
});
