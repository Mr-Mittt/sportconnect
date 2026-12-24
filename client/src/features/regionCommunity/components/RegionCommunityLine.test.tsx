import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RegionCommunityLine } from './RegionCommunityLine';

describe('RegionCommunityLine', () => {
  it('shows Country – Region · N players', () => {
    const { container } = render(<RegionCommunityLine countryName="Vietnam" regionName="Ho Chi Minh City" count={128} />);
    expect(container).toHaveTextContent('Vietnam – Ho Chi Minh City · 128 players');
  });

  it('drops the country below md (hidden by CSS, the region and count stay)', () => {
    render(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={4} />);
    expect(screen.getByText(/Vietnam –/)).toHaveClass('hidden', 'md:inline');
    expect(screen.getByText(/Hanoi · 4 players/)).not.toHaveClass('hidden');
  });

  it('uses the singular for one and shows zero as 0', () => {
    const { container, rerender } = render(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={1} />);
    expect(container).toHaveTextContent('Vietnam – Hanoi · 1 player');
    expect(container).not.toHaveTextContent('1 players');
    rerender(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={0} />);
    expect(container).toHaveTextContent('Vietnam – Hanoi · 0 players');
  });

  it('uses the sport-specific noun when the sport has one, the default otherwise', () => {
    const { container, rerender } = render(
      <RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={5} sportKey="badminton" />,
    );
    expect(container).toHaveTextContent('Vietnam – Hanoi · 5 shuttlers');
    rerender(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={1} sportKey="badminton" />);
    expect(container).toHaveTextContent('Vietnam – Hanoi · 1 shuttler');
    expect(container).not.toHaveTextContent('1 shuttlers');
    rerender(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={5} sportKey="tennis" />);
    expect(container).toHaveTextContent('Vietnam – Hanoi · 5 players');
  });

  it('is italic', () => {
    const { container } = render(<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={5} />);
    expect(container.firstElementChild).toHaveClass('italic');
  });

  it('truncates a long name instead of wrapping', () => {
    render(<RegionCommunityLine countryName="A very long country name" regionName="A very long region name" count={5} />);
    expect(screen.getByText(/A very long region name/)).toHaveClass('truncate');
  });
});
