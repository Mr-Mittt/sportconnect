import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { UserInfo, UserRelationship } from '../types';
import { UserInfoCard } from './UserInfoCard';

const info: UserInfo = {
  id: 'priya',
  fullName: 'Priya Shah',
  username: 'priyashah',
  avatarUrl: null,
  coverUrl: 'https://example.com/cover.png',
  bio: 'Plays most weekends.',
  activeSportIds: [],
};

function renderCard(overrides: Partial<React.ComponentProps<typeof UserInfoCard>> = {}) {
  const handlers = {
    onAdd: vi.fn(),
    onCancel: vi.fn(),
    onAccept: vi.fn(),
    onDecline: vi.fn(),
    onChat: vi.fn(),
    onRetry: vi.fn(),
  };
  render(
    <UserInfoCard
      name="Priya Shah"
      info={info}
      sports={[]}
      isLoading={false}
      isError={false}
      isSelf={false}
      relationship={{ status: 'NONE', requestId: null }}
      isActing={false}
      {...handlers}
      {...overrides}
    />,
  );
  return handlers;
}

function relationship(status: UserRelationship['status']): UserRelationship {
  return { status, requestId: status.startsWith('PENDING') ? 'req-1' : null };
}

describe('UserInfoCard (FRIEND-4)', () => {
  it('shows the name, @username, bio and the cover', () => {
    renderCard();
    expect(screen.getByText('Priya Shah')).toBeInTheDocument();
    expect(screen.getByText('@priyashah')).toBeInTheDocument();
    expect(screen.getByText('Plays most weekends.')).toBeInTheDocument();
    expect(document.querySelector('img[src="https://example.com/cover.png"]')).not.toBeNull();
  });

  it('shows the sport pills', () => {
    renderCard({
      sports: [{ key: 'badminton', label: 'Badminton', iconUrl: null, colorRamp: 'teal' }],
    });
    expect(screen.getByRole('img', { name: 'Badminton' })).toBeInTheDocument();
    expect(screen.queryByText('Badminton')).not.toBeInTheDocument();
  });

  it('NONE: only "Add friend", and it calls onAdd', async () => {
    const user = userEvent.setup();
    const handlers = renderCard({ relationship: relationship('NONE') });
    expect(screen.queryByRole('button', { name: 'Chat' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add friend' }));
    expect(handlers.onAdd).toHaveBeenCalledTimes(1);
  });

  it('PENDING_SENT: only "Cancel request", and it calls onCancel', async () => {
    const user = userEvent.setup();
    const handlers = renderCard({ relationship: relationship('PENDING_SENT') });
    expect(screen.queryByRole('button', { name: 'Add friend' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel request' }));
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
  });

  it('PENDING_RECEIVED: "Accept" and "Decline", each its own callback', async () => {
    const user = userEvent.setup();
    const handlers = renderCard({ relationship: relationship('PENDING_RECEIVED') });
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(handlers.onAccept).toHaveBeenCalledTimes(1);
    expect(handlers.onDecline).toHaveBeenCalledTimes(1);
    expect(handlers.onCancel).not.toHaveBeenCalled();
  });

  it('FRIENDS: only "Chat", and it calls onChat', async () => {
    const user = userEvent.setup();
    const handlers = renderCard({ relationship: relationship('FRIENDS') });
    expect(screen.queryByRole('button', { name: 'Add friend' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chat' }));
    expect(handlers.onChat).toHaveBeenCalledTimes(1);
  });

  it("the signed-in user's own card has no friend actions", () => {
    renderCard({ isSelf: true, relationship: relationship('NONE') });
    expect(screen.queryByRole('button', { name: 'Add friend' })).not.toBeInTheDocument();
  });

  it('no actions while the relationship is not known', () => {
    renderCard({ relationship: undefined, isLoading: true });
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add friend' })).not.toBeInTheDocument();
  });

  it('disables the action buttons while one is in flight (a double click sends one request)', () => {
    renderCard({ isActing: true, relationship: relationship('PENDING_RECEIVED') });
    expect(screen.getByRole('button', { name: 'Accept' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeDisabled();
  });

  it('an error shows a retry and no actions', async () => {
    const user = userEvent.setup();
    const handlers = renderCard({ isError: true, info: undefined, relationship: undefined });
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this profile.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(handlers.onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Priya Shah')).toBeInTheDocument();
  });
});
