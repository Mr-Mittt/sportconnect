import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SeasonStatusChip } from './SeasonStatusChip';

describe('SeasonStatusChip', () => {
  it('always shows the status as a word, so colour is never the only signal', () => {
    for (const [status, label] of [
      ['SCHEDULED', 'Scheduled'],
      ['ONGOING', 'Ongoing'],
      ['COMPLETED', 'Completed'],
      ['FINALISED', 'Finalised'],
      ['CANCELLED', 'Cancelled'],
    ] as const) {
      const { unmount } = render(<SeasonStatusChip status={status} />);
      expect(screen.getByTestId('season-status')).toHaveTextContent(label);
      expect(screen.getByTestId('season-status')).toHaveAttribute('data-status', status);
      unmount();
    }
  });

  it('uses the status colour: accent, success, muted, danger, primary', () => {
    const colours: Array<[Parameters<typeof SeasonStatusChip>[0]['status'], string]> = [
      ['SCHEDULED', 'text-text-accent'],
      ['ONGOING', 'text-text-success'],
      ['COMPLETED', 'text-text-muted'],
      ['CANCELLED', 'text-text-danger'],
      ['FINALISED', 'text-text-primary'],
    ];
    for (const [status, colour] of colours) {
      const { unmount } = render(<SeasonStatusChip status={status} />);
      expect(screen.getByTestId('season-status')).toHaveClass(colour);
      unmount();
    }
  });

  it('FINALISED has a lock instead of the dot', () => {
    const { container, rerender } = render(<SeasonStatusChip status="FINALISED" />);
    expect(container.querySelector('svg')).not.toBeNull();
    rerender(<SeasonStatusChip status="ONGOING" />);
    expect(container.querySelector('svg')).toBeNull();
  });
});
