import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CountingFromLabel } from './CountingFromLabel';
import { ResetPendingNotice } from './ResetPendingNotice';

describe('ResetPendingNotice and CountingFromLabel (CLIENT-SESSION-82)', () => {
  it('the notice says the numbers are rebuilding and Refresh asks again; it has no timer', async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn();
    render(<ResetPendingNotice onRefresh={onRefresh} />);
    expect(screen.getByRole('status')).toHaveTextContent('Rebuilding the numbers');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('Refresh is off while it is refreshing', () => {
    render(<ResetPendingNotice onRefresh={() => {}} isRefreshing />);
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled();
  });

  it('the label shows the date for the reader, and nothing without one', () => {
    const { rerender } = render(<CountingFromLabel date="2026-12-10" />);
    expect(screen.getByTestId('counting-from')).toHaveTextContent('Counting from Dec 10, 2026');
    rerender(<CountingFromLabel date={null} />);
    expect(screen.queryByTestId('counting-from')).not.toBeInTheDocument();
    rerender(<CountingFromLabel date={undefined} />);
    expect(screen.queryByTestId('counting-from')).not.toBeInTheDocument();
  });
});
