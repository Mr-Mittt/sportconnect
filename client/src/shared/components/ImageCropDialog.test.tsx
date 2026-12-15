import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import { ImageCropDialog } from './ImageCropDialog';

Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 800 });
Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', { configurable: true, get: () => 600 });

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:p'), revokeObjectURL: vi.fn() }));
});

function open(kind: 'avatar' | 'cover') {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(<ImageCropDialog file={new File(['x'], 'p.png', { type: 'image/png' })} kind={kind} label="Cover" onConfirm={onConfirm} onCancel={onCancel} />);
  return { onConfirm, onCancel };
}

describe('ImageCropDialog', () => {
  it('under StrictMode (the dev double-run) the picture it shows is a URL that was not revoked', () => {
    let n = 0;
    const revoked: string[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => `blob:p${++n}`), revokeObjectURL: vi.fn((u: string) => revoked.push(u)) }));
    render(
      <StrictMode>
        <ImageCropDialog file={new File(['x'], 'p.png', { type: 'image/png' })} kind="cover" label="Cover" onConfirm={vi.fn()} onCancel={vi.fn()} />
      </StrictMode>,
    );
    const shown = screen.getByTestId('crop-image').getAttribute('src');
    expect(shown).not.toBeNull();
    expect(revoked).not.toContain(shown);
  });

  it('cannot confirm before the picture has loaded', () => {
    open('cover');
    expect(screen.getByRole('button', { name: 'Use this crop' })).toBeDisabled();
  });

  it('confirms the whole width of a wide picture as a 3:1 region by default', async () => {
    const { onConfirm } = open('cover');
    fireEvent.load(screen.getByTestId('crop-image'));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Use this crop' }));

    const area = onConfirm.mock.calls[0][0] as { x: number; y: number; width: number; height: number };
    expect(area.width).toBeCloseTo(800);
    expect(area.height).toBeCloseTo(800 / 3);
    expect(area.x).toBeCloseTo(0);
  });

  it('moving the frame with the arrow keys moves the region, not the picture', async () => {
    const { onConfirm } = open('avatar');
    fireEvent.load(screen.getByTestId('crop-image'));
    const selection = screen.getByTestId('crop-selection');
    selection.focus();
    await userEvent.setup().keyboard('{ArrowRight}{ArrowRight}');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Use this crop' }));

    const area = onConfirm.mock.calls[0][0] as { x: number; width: number; height: number };
    expect(area.width).toBeCloseTo(600);
    expect(area.height).toBeCloseTo(600);
    // initial x is (800 - 600) / 2 = 100; two steps of 2% of the width move it 32 px.
    expect(area.x).toBeCloseTo(100 + 2 * 0.02 * 800);
  });

  it('shows the avatar position guide on a cover crop only', () => {
    open('cover');
    fireEvent.load(screen.getByTestId('crop-image'));
    expect(screen.getByTestId('crop-avatar-guide')).toBeInTheDocument();
  });

  it('shows no avatar guide on an avatar crop', () => {
    open('avatar');
    fireEvent.load(screen.getByTestId('crop-image'));
    expect(screen.queryByTestId('crop-avatar-guide')).not.toBeInTheDocument();
  });

  it('Cancel reports nothing chosen', async () => {
    const { onCancel, onConfirm } = open('cover');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
