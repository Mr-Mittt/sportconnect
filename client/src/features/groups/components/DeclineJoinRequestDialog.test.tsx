import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import enGroups from '@/locales/en/groups.json';
import viGroups from '@/locales/vi/groups.json';
import { DeclineJoinRequestDialog, MAX_DECLINE_REASON_LENGTH } from './DeclineJoinRequestDialog';

const baseProps = {
  isOpen: true,
  onClose: vi.fn(),
  onConfirm: vi.fn(),
  isSubmitting: false,
  requesterName: 'Priya Shah',
};

describe('DeclineJoinRequestDialog (CLIENT-GROUP-NOTIF-2)', () => {
  it('names the requester in the title and says the reason is optional and who sees it', () => {
    render(<DeclineJoinRequestDialog {...baseProps} />);
    expect(screen.getByText("Decline Priya Shah's request?")).toBeInTheDocument();
    expect(screen.getByLabelText('Reason (optional)')).toBeInTheDocument();
    expect(screen.getByText('They will see this in their notification.')).toBeInTheDocument();
  });

  it('confirms with the typed reason', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<DeclineJoinRequestDialog {...baseProps} onConfirm={onConfirm} />);
    await user.type(screen.getByLabelText('Reason (optional)'), 'The group is full');
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith('The group is full');
  });

  it('can be confirmed with the reason left empty', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<DeclineJoinRequestDialog {...baseProps} onConfirm={onConfirm} />);
    expect(screen.getByRole('button', { name: 'Decline' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith('');
  });

  it('Cancel closes without declining', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(<DeclineJoinRequestDialog {...baseProps} onClose={onClose} onConfirm={onConfirm} />);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('caps the reason at the server limit', () => {
    render(<DeclineJoinRequestDialog {...baseProps} />);
    expect(MAX_DECLINE_REASON_LENGTH).toBe(500);
    expect(screen.getByLabelText('Reason (optional)')).toHaveAttribute('maxlength', '500');
  });

  it('disables both buttons and says Declining… while submitting', () => {
    render(<DeclineJoinRequestDialog {...baseProps} isSubmitting />);
    expect(screen.getByRole('button', { name: 'Declining…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('has the same declineRequest keys in en and vi, each with text', () => {
    expect(Object.keys(viGroups.declineRequest).sort()).toEqual(Object.keys(enGroups.declineRequest).sort());
    for (const value of Object.values(viGroups.declineRequest)) expect(value.trim()).not.toBe('');
  });
});
