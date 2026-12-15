import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupPictureFields } from './GroupPictureFields';

const start = vi.fn();
const retry = vi.fn();
vi.mock('@/shared/hooks/useImageUpload', () => ({
  useImageUpload: () => ({ state: { status: 'idle' }, previewUrl: null, start, cancel: vi.fn(), retry, reset: vi.fn() }),
}));
vi.mock('@/shared/components/ImageCropDialog', () => ({
  ImageCropDialog: ({ file, onConfirm }: { file: File | null; onConfirm: (a: unknown) => void }) =>
    file ? <button onClick={() => onConfirm({ x: 0, y: 0, width: 1, height: 1 })}>crop-ok</button> : null,
}));

const removed = { avatar: false, cover: false };
async function pick(kind: 'avatar' | 'cover') {
  const input = screen.getByLabelText(kind === 'avatar' ? 'Group avatar file' : 'Group cover file');
  await userEvent.upload(input, new File(['x'], 'p.png', { type: 'image/png' }));
  await userEvent.click(screen.getByText('crop-ok'));
}
function coded(code: string) {
  return Object.assign(new Error(code), { isAxiosError: true, response: { status: 409, data: { success: false, message: code, errorCode: code } } });
}

describe('GroupPictureFields', () => {
  beforeEach(() => { start.mockReset(); retry.mockReset(); });

  it('hands a finished cover upload to the form', async () => {
    start.mockResolvedValue('m-1');
    const onPicture = vi.fn().mockResolvedValue(undefined);
    render(<GroupPictureFields avatarUrl={null} coverUrl={null} removed={removed} onPicture={onPicture} onRemove={vi.fn()} />);
    await pick('cover');
    await waitFor(() => expect(onPicture).toHaveBeenCalledWith('cover', 'm-1'));
  });

  it('uploads again once when the apply says MEDIA_NOT_FOUND', async () => {
    start.mockResolvedValue('m-1');
    retry.mockResolvedValue('m-2');
    const onPicture = vi.fn().mockRejectedValueOnce(coded('MEDIA_NOT_FOUND')).mockResolvedValueOnce(undefined);
    render(<GroupPictureFields avatarUrl={null} coverUrl={null} removed={removed} onPicture={onPicture} onRemove={vi.fn()} />);
    await pick('avatar');
    await waitFor(() => expect(onPicture).toHaveBeenLastCalledWith('avatar', 'm-2'));
    expect(onPicture).toHaveBeenCalledTimes(2);
  });

  it('shows the apply failure under the picture and does not retry another error', async () => {
    start.mockResolvedValue('m-1');
    const onPicture = vi.fn().mockRejectedValue(new Error('boom'));
    render(<GroupPictureFields avatarUrl={null} coverUrl={null} removed={removed} onPicture={onPicture} onRemove={vi.fn()} />);
    await pick('avatar');
    expect(await screen.findByRole('alert')).toHaveTextContent('The picture could not be saved. Try again.');
    expect(onPicture).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();
  });

  it('calls onRemove for the picture removed', async () => {
    const onRemove = vi.fn();
    render(<GroupPictureFields avatarUrl="https://cdn/a.webp" coverUrl={null} removed={removed} onPicture={vi.fn()} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Group avatar' }));
    expect(onRemove).toHaveBeenCalledWith('avatar');
  });
});
