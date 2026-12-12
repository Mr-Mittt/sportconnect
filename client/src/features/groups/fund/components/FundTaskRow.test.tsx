import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fundTask } from '../fundTestData';
import type { FundTask } from '../types';
import { FundTaskRow } from './FundTaskRow';

function renderRow(task: FundTask, side: 'assignee' | 'author' = 'assignee') {
  const onAction = vi.fn();
  render(
    <ul>
      <FundTaskRow task={task} side={side} onAction={onAction} />
    </ul>,
  );
  return { onAction };
}

describe('FundTaskRow (CLIENT-GROUP-FUND-2)', () => {
  it('shows an InFlow as money in: kind, +amount, the author, the message and the status', () => {
    renderRow(fundTask({ actions: ['DONE', 'DECLINE'] }));

    expect(screen.getByText('Collection')).toBeInTheDocument();
    expect(screen.getByText('100 000 ₫')).toHaveClass('text-success');
    expect(screen.getByText(/From Tina Tran/)).toBeInTheDocument();
    expect(screen.getByText('Note: Monthly fee')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
  });

  it('shows a request as money out in red with a minus', () => {
    renderRow(fundTask({ kind: 'OUT', actions: [] }), 'author');

    expect(screen.getByText('100 000 ₫')).toHaveClass('text-danger');
    expect(screen.getByText(/To Me Myself/)).toBeInTheDocument();
  });

  it('shows no response line on a fresh task, and a check and a cross to answer it', async () => {
    const user = userEvent.setup();
    const task = fundTask({ actions: ['DONE', 'DECLINE'] });
    const { onAction } = renderRow(task);

    expect(screen.queryByTestId('fund-task-response')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onAction).toHaveBeenNthCalledWith(1, task, 'DONE');
    expect(onAction).toHaveBeenNthCalledWith(2, task, 'DECLINE');
  });

  it("shows the Treasurer the member's answer and the two verdicts", async () => {
    const user = userEvent.setup();
    const task = fundTask({
      status: 'DONE',
      assigneeAction: 'DONE',
      assigneeComment: 'paid cash',
      authorName: 'Tina Tran',
      assigneeName: 'Me Myself',
      actions: ['VERIFY', 'REJECT', 'EDIT'],
    });
    const { onAction } = renderRow(task, 'author');

    expect(screen.getByTestId('fund-task-response')).toHaveTextContent(
      'Me Myself marked it as done (paid cash)',
    );
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    await user.click(screen.getByRole('button', { name: 'Not completed' }));
    expect(onAction).toHaveBeenNthCalledWith(1, task, 'VERIFY');
    expect(onAction).toHaveBeenNthCalledWith(2, task, 'REJECT');
  });

  it('keeps edit, cancel and remind in the three-dot menu, and the menu picks an action', async () => {
    const user = userEvent.setup();
    const task = fundTask({ actions: ['CANCEL', 'REMIND', 'EDIT'], authorId: 'user-me' });
    const { onAction } = renderRow(task, 'author');

    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
    await user.click(screen.getByTestId('fund-task-menu'));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Cancel',
      'Remind',
      'Edit',
    ]);
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(onAction).toHaveBeenCalledWith(task, 'EDIT');
  });

  it('says who a done task waits for next to the status, but not to the one who verifies', () => {
    const { unmount } = render(
      <ul>
        <FundTaskRow
          task={fundTask({ status: 'DONE', assigneeAction: 'DONE', actions: ['REMIND'] })}
          side="assignee"
          onAction={vi.fn()}
        />
      </ul>,
    );
    expect(screen.getByTestId('fund-task-waiting')).toHaveTextContent(
      'Waiting for Tina Tran to verify',
    );
    unmount();
    renderRow(
      fundTask({ status: 'DONE', assigneeAction: 'DONE', actions: ['VERIFY', 'REJECT'] }),
      'author',
    );
    expect(screen.queryByTestId('fund-task-waiting')).not.toBeInTheDocument();
  });

  it('shows a party that only waits no icon and no menu', () => {
    renderRow(fundTask({ status: 'DONE', assigneeAction: 'DONE', actions: [] }));

    expect(screen.queryByTestId('fund-task-menu')).not.toBeInTheDocument();
    expect(screen.queryByTestId('fund-task-response')).not.toBeInTheDocument();
  });
});
