import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RegionCommunityLine } from './RegionCommunityLine';

describe('RegionCommunityLine', () => {
  it('shows Country – Region · N players', () => {
    render(<RegionCommunityLine countryName="Vietnam" regionName="Ho Chi Minh City" count={128} />);
    expect(screen.getByText('Vietnam – Ho Chi Minh City · 128 players')).toBeInTheDocument();
  });

  it('uses the singular for one and shows zero as 0', () => {
    const { rerender } = render(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={1} />);
    expect(screen.getByText('Vietnam – Hanoi · 1 player')).toBeInTheDocument();
    rerender(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={0} />);
    expect(screen.getByText('Vietnam – Hanoi · 0 players')).toBeInTheDocument();
  });

  it('uses the sport-specific noun when the sport has one, the default otherwise', () => {
    const { rerender } = render(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={5} sportKey="badminton" />);
    expect(screen.getByText('Vietnam – Hanoi · 5 shuttlers')).toBeInTheDocument();
    rerender(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={1} sportKey="badminton" />);
    expect(screen.getByText('Vietnam – Hanoi · 1 shuttler')).toBeInTheDocument();
    rerender(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={5} sportKey="tennis" />);
    expect(screen.getByText('Vietnam – Hanoi · 5 players')).toBeInTheDocument();
  });

  it('is italic', () => {
    render(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={5} />);
    expect(screen.getByText('Vietnam – Hanoi · 5 players').parentElement).toHaveClass('italic');
  });

  it('truncates a long name instead of wrapping', () => {
    render(<RegionCommunityLine countryName="A very long country name" regionName="A very long region name" count={5} />);
    expect(screen.getByText(/A very long country name/)).toHaveClass('truncate');
  });
});
