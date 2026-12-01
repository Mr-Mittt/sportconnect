import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RankBadge, RankMedal } from './RankBadge';

describe('RankBadge (the rank column)', () => {
  it('is just the rank number: left-aligned, in a column of three digits (w-7), no medal and no change in it', () => {
    render(<RankBadge rank={2} />);
    const badge = screen.getByTestId('rank-badge');
    expect(badge).toHaveTextContent(/^2$/);
    expect(badge).toHaveClass('w-7', 'text-left');
    expect(screen.queryByTestId('medal')).toBeNull();
    expect(screen.queryByTestId('rank-change')).toBeNull();
  });

  it('every rank has the same column, so the numbers line up, up to three digits', () => {
    const { unmount } = render(<RankBadge rank={1} />);
    const first = screen.getByTestId('rank-badge').className;
    unmount();
    render(<RankBadge rank={123} />);
    expect(screen.getByTestId('rank-badge').className).toBe(first);
    expect(screen.getByTestId('rank-badge')).toHaveTextContent('123');
  });
});

describe('RankMedal', () => {
  it('draws a gold medal for rank 1, 1.5 times the size of the bronze one', () => {
    render(<RankMedal rank={1} />);
    const medal = screen.getByTestId('medal');
    expect(medal).toHaveAttribute('data-medal', 'gold');
    expect(medal).toHaveClass('text-medal-gold', 'size-7.5');
    expect(screen.getByText('Gold medal')).toHaveClass('sr-only');
  });

  it('silver for rank 2 (1.25 times the bronze size) and bronze for rank 3 (the base size)', () => {
    const { unmount } = render(<RankMedal rank={2} />);
    expect(screen.getByTestId('medal')).toHaveAttribute('data-medal', 'silver');
    expect(screen.getByTestId('medal')).toHaveClass('text-medal-silver', 'size-6.25');
    unmount();
    render(<RankMedal rank={3} />);
    expect(screen.getByTestId('medal')).toHaveAttribute('data-medal', 'bronze');
    expect(screen.getByTestId('medal')).toHaveClass('text-medal-bronze', 'size-5');
  });

  it('draws nothing from rank 4 on: no space is kept for a medal', () => {
    const { container } = render(<RankMedal rank={4} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("a tie for first gives each entry the gold medal (it follows the entry's own rank)", () => {
    render(
      <>
        <RankMedal rank={1} />
        <RankMedal rank={1} />
      </>,
    );
    expect(screen.getAllByTestId('medal').map((m) => m.getAttribute('data-medal'))).toEqual([
      'gold',
      'gold',
    ]);
  });
});
