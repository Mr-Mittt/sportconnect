import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FundAmountDialog } from './FundAmountDialog';

function renderDialog(props: Partial<React.ComponentProps<typeof FundAmountDialog>> = {}) {
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  render(
    <FundAmountDialog
      isOpen
      title="Make a request"
      submitLabel="Send request"
      isPending={false}
      onSubmit={onSubmit}
      onClose={onClose}
      {...props}
    />,
  );
  return { onSubmit, onClose };
}

describe('FundAmountDialog (CLIENT-GROUP-FUND-2)', () => {
  it('keeps submit off until there is an amount, groups the digits and sends the plain number with the trimmed message', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderDialog();
    const submit = screen.getByRole('button', { name: 'Send request' });

    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText('Amount'), '1500000');
    expect(screen.getByLabelText('Amount')).toHaveValue('1 500 000');
    await user.type(screen.getByLabelText('Message (optional)'), '  new balls ');
    await user.click(submit);

    expect(onSubmit).toHaveBeenCalledWith(1500000, 'new balls');
  });

  it('refuses an amount over the ceiling', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText('Amount'), '1000000000001');

    expect(screen.getByText('That amount is too large.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();
  });

  it('requires a message for an expense', async () => {
    const user = userEvent.setup();
    renderDialog({ messageRequired: true, submitLabel: 'Record' });

    await user.type(screen.getByLabelText('Amount'), '5000');
    expect(screen.getByRole('button', { name: 'Record' })).toBeDisabled();
    await user.type(screen.getByLabelText('What was it for?'), 'shuttlecocks');
    expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
  });

  it('starts from the values being edited and shows a failure', () => {
    renderDialog({
      initialAmount: 20000,
      initialMessage: 'old text',
      errorText: 'The task was changed by someone else.',
    });

    expect(screen.getByLabelText('Amount')).toHaveValue('20 000');
    expect(screen.getByLabelText('Message (optional)')).toHaveValue('old text');
    expect(screen.getByRole('alert')).toHaveTextContent('changed by someone else');
  });

  it('closes on Cancel', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalled();
  });
});
