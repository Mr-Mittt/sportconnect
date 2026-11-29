import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StatisticsOffConfirmDialog } from './StatisticsOffConfirmDialog';

function renderDialog(overrides: Partial<React.ComponentProps<typeof StatisticsOffConfirmDialog>> = {}) {
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  render(
    <StatisticsOffConfirmDialog
      isOpen
      onClose={onClose}
      onConfirm={onConfirm}
      isSubmitting={false}
      sportName="Badminton"
      {...overrides}
    />,
  );
  return { onClose, onConfirm };
}

describe('StatisticsOffConfirmDialog (SPORT-19)', () => {
  it('names the sport and says what switching off does', () => {
    renderDialog();
    expect(screen.getByRole('dialog')).toHaveTextContent('Switch off statistics and ranking?');
    expect(screen.getByRole('dialog')).toHaveTextContent('Statistics and leaderboards for Badminton stop showing');
    expect(screen.getByRole('dialog')).toHaveTextContent('The stored numbers are kept');
  });

  it('confirms and cancels through their own buttons', async () => {
    const user = userEvent.setup();
    const { onClose, onConfirm } = renderDialog();

    await user.click(screen.getByRole('button', { name: 'Switch off' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('disables both buttons while the switch-off is saving', () => {
    renderDialog({ isSubmitting: true });
    expect(screen.getByRole('button', { name: 'Switching off…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('renders nothing when closed', () => {
    renderDialog({ isOpen: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
