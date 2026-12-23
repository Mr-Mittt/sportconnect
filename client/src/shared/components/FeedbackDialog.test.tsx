import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FeedbackDialog } from './FeedbackDialog';

function setup(props: Partial<React.ComponentProps<typeof FeedbackDialog>> = {}) {
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  render(
    <FeedbackDialog
      isOpen
      onClose={onClose}
      onSubmit={onSubmit}
      isSubmitting={false}
      isSent={false}
      errorMessage={null}
      {...props}
    />,
  );
  return { onSubmit, onClose };
}

describe('FeedbackDialog', () => {
  it('keeps Send disabled while the message is empty or only spaces', async () => {
    const user = userEvent.setup();
    setup();
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'Your feedback' }), '   ');
    expect(send).toBeDisabled();
  });

  it('sends the typed message and counts it after trimming', async () => {
    const user = userEvent.setup();
    const { onSubmit } = setup();
    await user.type(screen.getByRole('textbox', { name: 'Your feedback' }), ' Great app ');
    expect(screen.getByText('9 / 2000')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit).toHaveBeenCalledWith(' Great app ');
  });

  it('refuses a message over 2000 characters and marks the counter', async () => {
    const user = userEvent.setup();
    const { onSubmit } = setup();
    const box = screen.getByRole('textbox', { name: 'Your feedback' });
    await user.click(box);
    await user.paste('a'.repeat(2001));
    expect(screen.getByText('2001 / 2000')).toHaveClass('text-text-danger');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('accepts exactly 2000 characters', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('textbox', { name: 'Your feedback' }));
    await user.paste('a'.repeat(2000));
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('renders the error message from the parent', () => {
    setup({ errorMessage: 'You can send more in 600 seconds.' });
    expect(screen.getByRole('alert')).toHaveTextContent('You can send more in 600 seconds.');
  });

  it('shows Sending… and disables Send while the request is in flight', () => {
    setup({ isSubmitting: true });
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
  });

  it('turns into a thank-you with one Close button once sent', async () => {
    const user = userEvent.setup();
    const { onClose } = setup({ isSent: true });
    expect(screen.getByText('Thank you! Your feedback was sent.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('Cancel closes without sending', async () => {
    const user = userEvent.setup();
    const { onClose, onSubmit } = setup();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
