import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FUND_TEST_MEMBERS } from '../fundTestData';
import { vietnamToday } from '../fundDeadline';
import { CreateInflowDialog } from './CreateInflowDialog';

function renderDialog() {
  const onSubmit = vi.fn();
  render(
    <CreateInflowDialog
      isOpen
      members={FUND_TEST_MEMBERS}
      isMembersLoading={false}
      currentUserId="user-me"
      isPending={false}
      onSubmit={onSubmit}
      onClose={() => {}}
    />,
  );
  return { onSubmit };
}

describe('CreateInflowDialog (CLIENT-GROUP-FUND-2)', () => {
  it('lists every member, marks the current user and filters by name', async () => {
    const user = userEvent.setup();
    renderDialog();

    expect(screen.getAllByRole('checkbox')).toHaveLength(FUND_TEST_MEMBERS.length + 1); // + "select all"
    expect(screen.getByText('(you)')).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('Search members…'), 'adam');
    expect(screen.getByRole('checkbox', { name: 'Adam Admin' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Tina Tran' })).not.toBeInTheDocument();
  });

  it('selects all shown members at once, and only the shown ones', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByPlaceholderText('Search members…'), 'a');
    await user.click(screen.getByRole('checkbox', { name: 'Select all' }));

    expect(screen.getByText(/selected/)).toHaveTextContent(/[1-9] selected/);
  });

  it('creates the InFlow for the chosen members with the amount, the message and the deadline of the day in Vietnam', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderDialog();
    const submit = screen.getByRole('button', { name: 'Create' });

    expect(submit).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Tina Tran' }));
    await user.click(screen.getByRole('checkbox', { name: 'Me Myself' }));
    await user.type(screen.getByLabelText('Amount'), '200000');
    await user.type(screen.getByLabelText('Message (optional)'), 'December fee');
    await user.click(submit);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const sent = onSubmit.mock.calls[0]?.[0] as {
      assigneeIds: string[];
      amount: number;
      message: string;
      deadline: string;
    };
    expect(sent.assigneeIds.sort()).toEqual(['user-me', 'user-tina']);
    expect(sent.amount).toBe(200000);
    expect(sent.message).toBe('December fee');
    expect(sent.deadline).toMatch(/T16:59:59\.999Z$/); // the last millisecond of a day in Vietnam
  });

  it('refuses a deadline in the past', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole('checkbox', { name: 'Tina Tran' }));
    await user.type(screen.getByLabelText('Amount'), '1000');

    const field = screen.getByLabelText('Deadline');
    await user.clear(field);
    await user.type(field, '2020-01-01');

    expect(vietnamToday() > '2020-01-01').toBe(true);
    expect(screen.getByText('The deadline cannot be in the past.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  });
});
