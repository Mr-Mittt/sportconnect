import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SportStatisticsSwitch } from './SportStatisticsSwitch';

function renderSwitch(overrides: Partial<React.ComponentProps<typeof SportStatisticsSwitch>> = {}) {
  const onRequestChange = vi.fn();
  render(
    <SportStatisticsSwitch
      enabled={false}
      isSaving={false}
      errorMessage={null}
      showNoColumnsNote={false}
      onRequestChange={onRequestChange}
      {...overrides}
    />,
  );
  return { onRequestChange };
}

describe('SportStatisticsSwitch (SPORT-19)', () => {
  it('shows the saved state and reports the state the admin asked for', async () => {
    const user = userEvent.setup();
    const { onRequestChange } = renderSwitch({ enabled: false });

    const toggle = screen.getByRole('switch', { name: 'Statistics and ranking' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await user.click(toggle);
    expect(onRequestChange).toHaveBeenCalledWith(true);
  });

  it('asks for off when it is on', async () => {
    const user = userEvent.setup();
    const { onRequestChange } = renderSwitch({ enabled: true });

    const toggle = screen.getByRole('switch', { name: 'Statistics and ranking' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await user.click(toggle);
    expect(onRequestChange).toHaveBeenCalledWith(false);
  });

  it('is disabled while saving', () => {
    renderSwitch({ isSaving: true });
    expect(screen.getByRole('switch', { name: 'Statistics and ranking' })).toBeDisabled();
  });

  it('says what the switch does, including that a group switch needs this one on', () => {
    renderSwitch();
    expect(screen.getByText(/counts finished sessions and allows ranking games/)).toBeInTheDocument();
    expect(screen.getByText(/own statistics switch only works while this one is on/)).toBeInTheDocument();
    expect(screen.getByText(/Saved as soon as you switch it/)).toBeInTheDocument();
  });

  it('shows the no-columns note only when asked to', () => {
    const { unmount } = render(
      <SportStatisticsSwitch
        enabled
        isSaving={false}
        errorMessage={null}
        showNoColumnsNote
        onRequestChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('note')).toHaveTextContent('STATISTICS_NOT_CONFIGURED');
    unmount();

    renderSwitch({ enabled: true, showNoColumnsNote: false });
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('shows a failed save as an alert', () => {
    renderSwitch({ errorMessage: 'Sport not found' });
    expect(screen.getByRole('alert')).toHaveTextContent('Sport not found');
  });
});
