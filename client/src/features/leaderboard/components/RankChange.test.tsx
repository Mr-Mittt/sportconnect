import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RankChange } from './RankChange';

describe('RankChange', () => {
  it('shows nothing at all when there is no previous rank (no "new" badge)', () => {
    const { container } = render(<RankChange rank={4} prevRank={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('an entry that moved up shows an up arrow, the number and a sentence for a screen reader', () => {
    render(<RankChange rank={2} prevRank={5} />);
    const change = screen.getByTestId('rank-change');
    expect(change).toHaveAttribute('data-direction', 'up');
    expect(change).toHaveClass('text-text-success');
    expect(change).toHaveTextContent('3');
    expect(screen.getByText('3 places up since the last build')).toBeInTheDocument();
  });

  it('down: a down arrow, singular wording for one place', () => {
    render(<RankChange rank={5} prevRank={4} />);
    expect(screen.getByTestId('rank-change')).toHaveAttribute('data-direction', 'down');
    expect(screen.getByText('1 place down since the last build')).toBeInTheDocument();
  });

  it('since the season started: the same arrow and number, with the sentence about the start', () => {
    render(<RankChange rank={1} prevRank={4} since="start" />);
    expect(screen.getByTestId('rank-change')).toHaveAttribute('data-direction', 'up');
    expect(screen.getByText('3 places up since the season started')).toBeInTheDocument();
    expect(screen.queryByText(/since the last build/)).toBeNull();
  });

  it('since the season started: unchanged and down are spoken for the start too', () => {
    const { unmount } = render(<RankChange rank={2} prevRank={2} since="start" />);
    expect(screen.getByText('Unchanged since the season started')).toHaveClass('sr-only');
    unmount();
    render(<RankChange rank={3} prevRank={2} since="start" />);
    expect(screen.getByText('1 place down since the season started')).toBeInTheDocument();
  });

  it('unchanged is spoken, not drawn', () => {
    render(<RankChange rank={3} prevRank={3} />);
    expect(screen.queryByTestId('rank-change')).toBeNull();
    expect(screen.getByText('Unchanged since the last build')).toHaveClass('sr-only');
  });
});
