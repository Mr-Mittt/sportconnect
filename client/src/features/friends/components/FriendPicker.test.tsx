import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FriendPicker } from './FriendPicker';

describe('FriendPicker (CLIENT-MOBILE-SUPPORT-2)', () => {
  it('shows the placeholder when nobody is selected and the name when someone is', () => {
    const { rerender } = render(
      <FriendPicker selectedName={null} isOpen={false} onOpenChange={() => {}}>
        <p>rail</p>
      </FriendPicker>,
    );
    expect(screen.getByRole('button', { name: 'Choose a friend' })).toHaveTextContent(
      'Select a friend',
    );
    rerender(
      <FriendPicker selectedName="Priya Shah" isOpen={false} onOpenChange={() => {}}>
        <p>rail</p>
      </FriendPicker>,
    );
    expect(screen.getByRole('button', { name: 'Choose a friend' })).toHaveTextContent('Priya Shah');
  });

  it('holds the rail only while open, and asks to open on click', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <FriendPicker selectedName={null} isOpen={false} onOpenChange={onOpenChange}>
        <p>rail content</p>
      </FriendPicker>,
    );
    expect(screen.queryByText('rail content')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Choose a friend' }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    rerender(
      <FriendPicker selectedName={null} isOpen onOpenChange={onOpenChange}>
        <p>rail content</p>
      </FriendPicker>,
    );
    expect(screen.getByText('rail content')).toBeInTheDocument();
  });
});
