import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeStatsResetData } from '../fixtures';
import { GroupStatsResetSection } from './GroupStatsResetSection';

const PENDING = { groupId: 1, resetDate: null, targetDate: '2026-12-10', resetState: 'PENDING' as const };

function renderSection(data: Parameters<typeof makeStatsResetData>[0] = {}, canEdit = true) {
  const onSet = vi.fn();
  const view = render(<GroupStatsResetSection canEdit={canEdit} data={makeStatsResetData({ onSet, ...data })} />);
  return { onSet, ...view };
}

describe('GroupStatsResetSection (CLIENT-SESSION-82)', () => {
  it('renders nothing while the reset is null (sport has no statistics) or undefined (loading, or an older server)', () => {
    const { container, rerender } = renderSection({ reset: null });
    expect(container).toBeEmptyDOMElement();
    rerender(<GroupStatsResetSection canEdit data={makeStatsResetData({ reset: undefined })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says which games count: all, or from the date', () => {
    const { rerender } = renderSection();
    expect(screen.getByTestId('stats-reset-current')).toHaveTextContent('Counting all games.');
    rerender(
      <GroupStatsResetSection
        canEdit
        data={makeStatsResetData({ reset: { groupId: 1, resetDate: '2026-12-10', targetDate: '2026-12-10', resetState: 'READY' } })}
      />,
    );
    expect(screen.getByTestId('stats-reset-current')).toHaveTextContent('Counting from Dec 10, 2026.');
  });

  it('limits the date field to the group creation day and today', () => {
    renderSection();
    const input = screen.getByLabelText('Reset date');
    expect(input).toHaveAttribute('min', '2026-06-05');
    expect(input).toHaveAttribute('max', '2026-12-18');
  });

  it('picking a date asks first and confirming saves it; cancelling saves nothing', async () => {
    const user = userEvent.setup();
    const { onSet } = renderSection();
    const apply = screen.getByRole('button', { name: 'Reset from this date' });
    expect(apply).toBeDisabled();

    await user.type(screen.getByLabelText('Reset date'), '2026-12-10');
    await user.click(apply);
    let dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('only games from Dec 10, 2026 on');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onSet).not.toHaveBeenCalled();

    await user.click(apply);
    dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Reset' }));
    expect(onSet).toHaveBeenCalledExactlyOnceWith('2026-12-10');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a date outside the limits, or the date already applied, cannot be applied', async () => {
    const user = userEvent.setup();
    renderSection({ reset: { groupId: 1, resetDate: '2026-12-10', targetDate: '2026-12-10', resetState: 'READY' } });
    const apply = screen.getByRole('button', { name: 'Reset from this date' });
    const input = screen.getByLabelText('Reset date');
    await user.type(input, '2026-12-19');
    expect(apply).toBeDisabled();
    await user.clear(input);
    await user.type(input, '2026-06-04');
    expect(apply).toBeDisabled();
    await user.clear(input);
    await user.type(input, '2026-12-10');
    expect(apply).toBeDisabled();
    await user.clear(input);
    await user.type(input, '2026-12-11');
    expect(apply).toBeEnabled();
  });

  it('Clear (only while a reset is applied) asks first and saves null', async () => {
    const user = userEvent.setup();
    const { onSet, unmount } = renderSection();
    expect(screen.queryByRole('button', { name: 'Clear reset' })).not.toBeInTheDocument();
    unmount();

    const second = renderSection({ reset: { groupId: 1, resetDate: '2026-12-10', targetDate: '2026-12-10', resetState: 'READY' } });
    await user.click(screen.getByRole('button', { name: 'Clear reset' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('count every game again');
    expect(second.onSet).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Clear' }));
    expect(second.onSet).toHaveBeenCalledExactlyOnceWith(null);
    expect(onSet).not.toHaveBeenCalled();
  });

  it.each([['PENDING' as const], ['FAILED' as const]])('while %s the date field and both buttons are off and the notice says so', (resetState) => {
    renderSection({ reset: { ...PENDING, resetDate: '2026-12-01', resetState } });
    expect(screen.getByLabelText('Reset date')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reset from this date' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear reset' })).toBeDisabled();
    expect(screen.getByTestId('stats-reset-recounting')).toHaveTextContent('Rebuilding the numbers');
  });

  it('a plain member only reads: no field, no buttons', () => {
    renderSection({ reset: { groupId: 1, resetDate: '2026-12-10', targetDate: '2026-12-10', resetState: 'READY' } }, false);
    expect(screen.getByTestId('stats-reset-current')).toHaveTextContent('Counting from Dec 10, 2026.');
    expect(screen.queryByLabelText('Reset date')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the coded error line, or the static one', () => {
    const { rerender } = renderSection({ isError: true, errorText: 'Pick a date from the day the group was created up to today.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a date from the day');
    rerender(<GroupStatsResetSection canEdit data={makeStatsResetData({ isError: true })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not change the reset');
  });
});
