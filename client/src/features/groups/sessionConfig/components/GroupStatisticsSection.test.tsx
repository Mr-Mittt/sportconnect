import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeStatisticsSettingData } from '../fixtures';
import { GroupStatisticsSection } from './GroupStatisticsSection';

function renderSection(
  data: Parameters<typeof makeStatisticsSettingData>[0] = {},
  canEdit = true,
) {
  const onSet = vi.fn();
  const view = render(
    <GroupStatisticsSection canEdit={canEdit} data={makeStatisticsSettingData({ onSet, ...data })} />,
  );
  return { onSet, ...view };
}

describe('GroupStatisticsSection (CLIENT-SESSION-60)', () => {
  it('renders nothing while the switch is null or undefined', () => {
    const { container, rerender } = renderSection({ statisticsEnabled: null });
    expect(container).toBeEmptyDOMElement();
    rerender(<GroupStatisticsSection canEdit data={makeStatisticsSettingData({ statisticsEnabled: undefined })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the state, the row text and the hint, including the post and the counting-from-now rule', () => {
    renderSection({ statisticsEnabled: false });

    expect(screen.getByRole('switch', { name: 'Statistics and leaderboard', checked: false })).toBeInTheDocument();
    expect(screen.getByText(/Turning it on counts sessions from now on/)).toBeInTheDocument();
    expect(screen.getByText(/Turning it off stops counting and keeps what was counted/)).toBeInTheDocument();
    expect(screen.getByText(/The group sees a post each time/)).toBeInTheDocument();
  });

  it('turning on asks first, and confirming saves true and closes the dialog', async () => {
    const user = userEvent.setup();
    const { onSet } = renderSection({ statisticsEnabled: false });

    await user.click(screen.getByRole('switch', { name: 'Statistics and leaderboard', checked: false }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Turn on statistics and leaderboard?');
    expect(onSet).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onSet).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('turning off asks first, and confirming saves false', async () => {
    const user = userEvent.setup();
    const { onSet } = renderSection({ statisticsEnabled: true });

    await user.click(screen.getByRole('switch', { name: 'Statistics and leaderboard', checked: true }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Turn off statistics and leaderboard?');
    expect(dialog).toHaveTextContent('What was counted stays visible');
    expect(onSet).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    expect(onSet).toHaveBeenCalledWith(false);
  });

  it('cancelling the confirmation sends nothing, in both directions', async () => {
    const user = userEvent.setup();
    const { onSet } = renderSection({ statisticsEnabled: true });

    await user.click(screen.getByRole('switch', { name: 'Statistics and leaderboard', checked: true }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onSet).not.toHaveBeenCalled();

    await user.click(screen.getByRole('switch', { name: 'Statistics and leaderboard', checked: true }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onSet).not.toHaveBeenCalled();
  });

  it('a member cannot change it: no button, only the state', () => {
    renderSection({ statisticsEnabled: true }, false);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('On')).toBeInTheDocument();
  });

  it('shows the coded line of a failed save, else its own static line', () => {
    const { rerender } = renderSection({ statisticsEnabled: true, isError: true, errorText: 'Only the group owner or an admin can do that.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Only the group owner or an admin can do that.');

    rerender(<GroupStatisticsSection canEdit data={makeStatisticsSettingData({ statisticsEnabled: true, isError: true })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not change the setting. Please try again.');
  });

  it('shows no alert when nothing failed', () => {
    renderSection({ statisticsEnabled: true });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
