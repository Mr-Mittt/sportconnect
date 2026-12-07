import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandWordmark } from './BrandWordmark';

describe('BrandWordmark (CLIENT-BRAND-1)', () => {
  it('shows the plain name and no hat outside the season', () => {
    render(<BrandWordmark now={new Date(2026, 5, 15)} />);
    expect(screen.getByText('YourSport')).toBeInTheDocument();
    expect(screen.queryByTestId('brand-santa-hat')).not.toBeInTheDocument();
  });

  it('adds a decorative hat inside the season, with the same text and name', () => {
    const { container } = render(<BrandWordmark now={new Date(2026, 11, 20)} />);
    const hat = screen.getByTestId('brand-santa-hat');
    expect(hat).toHaveAttribute('aria-hidden', 'true');
    expect(container.textContent).toBe('YourSport');
    expect(screen.getByText('YourSport')).toBeInTheDocument();
  });
});
