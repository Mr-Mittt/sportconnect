import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SuggestedGroup } from '@/features/feed/types';
import { SuggestedGroupCard } from './SuggestedGroupCard';

function suggested(overrides: Partial<SuggestedGroup> = {}): SuggestedGroup {
  return {
    id: 7,
    sportId: 5,
    groupName: 'Riverside Smashers',
    description: 'Friendly doubles every Thursday.',
    avatarUrl: null,
    memberCount: 18,
    createdByFullName: 'Jordan Lee',
    broadcast: {
      postId: 70,
      content: 'Two spots open this Thursday!',
      createdAt: '2026-12-04T08:00:00Z',
      broadcastEndTime: '2026-12-06T08:00:00Z',
      authorId: 'user-9',
      authorFullName: 'Priya Shah',
      authorAvatarUrl: null,
    },
    ...overrides,
  };
}

describe('SuggestedGroupCard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('shows the group, its member count, description and the newest broadcast with its author and age', () => {
    render(
      <SuggestedGroupCard
        group={suggested()}
        ramp="teal"
        isRequesting={false}
        onAskToJoin={vi.fn()}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Riverside Smashers' })).toBeInTheDocument();
    expect(screen.getByText('18 members')).toBeInTheDocument();
    expect(screen.getByText('Friendly doubles every Thursday.')).toBeInTheDocument();
    expect(screen.getByText('Two spots open this Thursday!')).toBeInTheDocument();
    expect(screen.getByText(/Broadcast from Priya Shah/)).toHaveTextContent('2h ago');
  });

  it('omits the broadcast block and the description when the group has neither', () => {
    render(
      <SuggestedGroupCard
        group={suggested({ broadcast: null, description: null })}
        ramp=""
        isRequesting={false}
        onAskToJoin={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Broadcast from/)).not.toBeInTheDocument();
    expect(screen.queryByText('Friendly doubles every Thursday.')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Ask to join Riverside Smashers' }),
    ).toBeInTheDocument();
  });

  it('Ask to join sends the group name, nothing else', async () => {
    vi.useRealTimers();
    const user = userEvent.setup();
    const onAskToJoin = vi.fn();
    render(
      <SuggestedGroupCard
        group={suggested()}
        ramp=""
        isRequesting={false}
        onAskToJoin={onAskToJoin}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Ask to join Riverside Smashers' }));
    expect(onAskToJoin).toHaveBeenCalledExactlyOnceWith('Riverside Smashers');
  });

  it('is disabled and says it is requesting while the request is in flight', () => {
    render(<SuggestedGroupCard group={suggested()} ramp="" isRequesting onAskToJoin={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Ask to join Riverside Smashers' });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Requesting…');
  });
});
