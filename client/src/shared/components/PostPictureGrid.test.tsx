import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { PostMedia } from '@/features/feed/types';
import { PostPictureGrid } from './PostPictureGrid';

function pictures(count: number): PostMedia[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    mediaType: 'image' as const,
    mediaUrl: `/full-${i + 1}.webp`,
    thumbnailUrl: `/thumb-${i + 1}.webp`,
    displayOrder: i,
  }));
}

describe('PostPictureGrid (CLIENT-MEDIA-4)', () => {
  it('draws nothing for a post with no pictures (the server may leave them out, which is normal)', () => {
    const { container } = render(<PostPictureGrid media={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('draws nothing for a video row', () => {
    const { container } = render(
      <PostPictureGrid media={[{ ...pictures(1)[0], mediaType: 'video' }]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the thumbnail of each picture, in order', () => {
    render(<PostPictureGrid media={pictures(3)} />);
    const list = screen.getByRole('list', { name: '3 pictures' });
    // a decorative picture (alt="") has no img role, the tile's button carries the name
    const sources = Array.from(list.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(sources).toEqual(['/thumb-1.webp', '/thumb-2.webp', '/thumb-3.webp']);
  });

  it('falls back to the full picture when there is no thumbnail', () => {
    render(<PostPictureGrid media={[{ ...pictures(1)[0], thumbnailUrl: null }]} />);
    expect(screen.getByRole('list').querySelector('img')).toHaveAttribute('src', '/full-1.webp');
  });

  it('shows four tiles and "+N" for the rest when there are more than four', () => {
    render(<PostPictureGrid media={pictures(7)} />);
    expect(screen.getAllByRole('button', { name: /^Open picture/ })).toHaveLength(4);
    expect(screen.getByText('+3')).toBeInTheDocument();
  });

  it('opens the full picture on a click, and steps through all of them, not only the tiles', async () => {
    const user = userEvent.setup();
    render(<PostPictureGrid media={pictures(6)} />);
    await user.click(screen.getByRole('button', { name: 'Open picture 2 of 6' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/full-2.webp');
    expect(within(dialog).getByText('2/6')).toBeInTheDocument();
    for (let i = 0; i < 4; i += 1)
      await user.click(within(dialog).getByRole('button', { name: 'Next picture' }));
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/full-6.webp');
    expect(within(dialog).getByRole('button', { name: 'Next picture' })).toBeDisabled();
  });

  it('the Left and Right arrow keys step through the pictures, and stop at both ends', async () => {
    const user = userEvent.setup();
    render(<PostPictureGrid media={pictures(3)} />);
    await user.click(screen.getByRole('button', { name: 'Open picture 1 of 3' }));
    const dialog = screen.getByRole('dialog');
    await user.keyboard('{ArrowLeft}');
    expect(within(dialog).getByText('1/3')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(within(dialog).getByText('3/3')).toBeInTheDocument();
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/full-3.webp');
    await user.keyboard('{ArrowRight}');
    expect(within(dialog).getByText('3/3')).toBeInTheDocument();
    await user.keyboard('{ArrowLeft}');
    expect(within(dialog).getByText('2/3')).toBeInTheDocument();
  });

  it('a swipe on the picture steps through the pictures: left for the next, right for the previous, and a short or vertical move does nothing', async () => {
    const user = userEvent.setup();
    render(<PostPictureGrid media={pictures(3)} />);
    await user.click(screen.getByRole('button', { name: 'Open picture 1 of 3' }));
    const dialog = screen.getByRole('dialog');
    const picture = within(dialog).getByRole('img');
    const swipe = (fromX: number, toX: number, fromY = 100, toY = 100) => {
      const from = [{ clientX: fromX, clientY: fromY }];
      fireEvent.touchStart(picture, { touches: from, changedTouches: from });
      fireEvent.touchEnd(picture, {
        touches: [],
        changedTouches: [{ clientX: toX, clientY: toY }],
      });
    };
    swipe(200, 100);
    expect(within(dialog).getByText('2/3')).toBeInTheDocument();
    swipe(200, 180); // too short
    swipe(200, 140, 100, 300); // mostly vertical
    expect(within(dialog).getByText('2/3')).toBeInTheDocument();
    swipe(100, 200);
    expect(within(dialog).getByText('1/3')).toBeInTheDocument();
    swipe(100, 200); // already first
    expect(within(dialog).getByText('1/3')).toBeInTheDocument();
  });

  it('has no previous / next for a single picture', async () => {
    const user = userEvent.setup();
    render(<PostPictureGrid media={pictures(1)} />);
    await user.click(screen.getByRole('button', { name: 'Open picture 1 of 1' }));
    expect(screen.queryByRole('button', { name: 'Next picture' })).not.toBeInTheDocument();
  });
});
