import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import type { Location } from '@/shared/types/location';
import type { Session } from '@/shared/types/session';
import { SessionCard } from './SessionCard';

const sportsByKey: Record<SportKey, SportProfile> = {
  football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  basketball: { key: 'basketball', label: 'Basketball', iconUrl: '/images/sports/basketball.png', colorRamp: 'coral' },
  tennis: { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
};

const location: Location = {
  id: 1,
  sportId: 6,
  sportName: 'Basketball',
  name: 'Riverside Courts',
  address: null,
  latitude: null,
  longitude: null,
  sourceMapsUrl: null,
  claimedByVendorId: null,
  createdBy: 'user-1',
  createdAt: '2026-06-01T10:00:00Z',
  updatedAt: '2026-06-01T10:00:00Z',
};

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 1,
    groupId: null,
    sessionType: 'STANDALONE',
    createdBy: 'user-1',
    createdByFullName: 'Jordan Lee',
    sportId: 6,
    sportName: 'Basketball',
    title: 'Sunday pickup run',
    description: null,
    location,
    locationNote: null,
    scheduledStart: '2026-08-01T19:00:00',
    scheduledEndAt: null,
    status: 'SCHEDULED',
    cancelReason: null,
    cancelledBy: null,
    cancelledByFullName: null,
    cancelledAt: null,
    participantCount: 3,
    // 9999 = the backend's "uncapped" sentinel — keeps the plain "N participants" text the
    // default here; individual tests below override it to exercise the "N/capacity" display.
    capacity: 9999,
    feeType: 'FREE',
    feeAmountVnd: null,
    initialSlot: 0,
    maleSlots: null,
    femaleSlots: null,
    gameMood: 5,
    feeNote: null,
    autoApprove: false,
    isPublic: true,
    likeCount: 0,
    isLikedByCurrentUser: false,
    callerParticipation: null,
    createdAt: '2026-07-01T10:00:00Z',
    updatedAt: '2026-07-01T10:00:00Z',
    ...overrides,
  };
}

const noopParticipationAction = () => {};
const noPendingAction = () => false;

describe('SessionCard', () => {
  it('renders the title, status, location, and participant count (defaults to size="full")', () => {
    render(
      <SessionCard
        session={makeSession()}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByText('Sunday pickup run')).toBeInTheDocument();
    expect(screen.getByText('Scheduled')).toBeInTheDocument();
    expect(screen.getByText('Riverside Courts')).toBeInTheDocument();
    expect(screen.getByText('3 participants')).toBeInTheDocument();
  });

  it('renders the same content at size="compact"', () => {
    render(
      <SessionCard
        size="compact"
        session={makeSession()}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByText('Sunday pickup run')).toBeInTheDocument();
    expect(screen.getByText('Scheduled')).toBeInTheDocument();
    expect(screen.getByText('Riverside Courts')).toBeInTheDocument();
    expect(screen.getByText('3 participants')).toBeInTheDocument();
  });

  it('falls back to "{sportName} session" when title is null', () => {
    render(
      <SessionCard
        session={makeSession({ title: null })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByText('Basketball session')).toBeInTheDocument();
  });

  it('singularizes "1 participant"', () => {
    render(
      <SessionCard
        session={makeSession({ participantCount: 1 })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByText('1 participant')).toBeInTheDocument();
  });

  it('shows "N/capacity participants" once a real capacity was chosen', () => {
    render(
      <SessionCard
        session={makeSession({ participantCount: 3, capacity: 10 })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByText('3/10 participants')).toBeInTheDocument();
  });

  it('shows the fee — Free, Split cost, or a formatted VND amount', () => {
    const { rerender } = render(
      <SessionCard
        session={makeSession()}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByText('Free')).toBeInTheDocument();

    rerender(
      <SessionCard
        session={makeSession({ feeType: 'SPLIT' })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByText('Split cost')).toBeInTheDocument();

    rerender(
      <SessionCard
        session={makeSession({ feeType: 'FIXED', feeAmountVnd: 50000 })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByText('50 000 ₫')).toBeInTheDocument();
  });

  it('calls onViewDetails with the session id when "View details" is clicked', async () => {
    const user = userEvent.setup();
    const onViewDetails = vi.fn();
    render(
      <SessionCard
        session={makeSession({ id: 42 })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={onViewDetails}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    await user.click(screen.getByRole('button', { name: /view details/i }));
    expect(onViewDetails).toHaveBeenCalledWith(42);
  });

  it('shows a Join action for a session the caller has no row on, and calls onParticipationAction', async () => {
    const user = userEvent.setup();
    const onParticipationAction = vi.fn();
    render(
      <SessionCard
        session={makeSession({ id: 42 })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={onParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    await user.click(screen.getByRole('button', { name: /join/i }));
    expect(onParticipationAction).toHaveBeenCalledWith(42, 'JOIN');
  });

  it('shows a Leave action when the caller is JOINED', () => {
    render(
      <SessionCard
        session={makeSession({
          scheduledStart: new Date(Date.now() + 86_400_000).toISOString(), // CLIENT-GL-51: Leave ends 15 minutes before the start
          callerParticipation: {
            id: 1,
            sessionId: 1,
            userId: 'user-1',
            userFullName: '',
            userAvatarUrl: null,
            status: 'JOINED',
            rejectReason: null,
            createdAt: '2026-07-01T10:00:00Z',
          },
        })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByRole('button', { name: /leave/i })).toBeInTheDocument();
  });

  it('hides Leave for the session creator, even when JOINED', () => {
    render(
      <SessionCard
        session={makeSession({
          callerParticipation: {
            id: 1,
            sessionId: 1,
            userId: 'user-1',
            userFullName: '',
            userAvatarUrl: null,
            status: 'JOINED',
            rejectReason: null,
            createdAt: '2026-07-01T10:00:00Z',
          },
        })}
        sportsByKey={sportsByKey}
        currentUserId="user-1" // matches makeSession()'s default createdBy
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.queryByRole('button', { name: /leave/i })).not.toBeInTheDocument();
  });

  it('clicking the card itself opens details too, without double-firing when a nested button is clicked', async () => {
    const user = userEvent.setup();
    const onViewDetails = vi.fn();
    const onParticipationAction = vi.fn();
    render(
      <SessionCard
        session={makeSession({ id: 42 })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={onViewDetails}
        onParticipationAction={onParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );

    await user.click(screen.getByText('Sunday pickup run'));
    expect(onViewDetails).toHaveBeenCalledWith(42);
    expect(onViewDetails).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /join/i }));
    expect(onParticipationAction).toHaveBeenCalledWith(42, 'JOIN');
    // The card's own click handler must not also fire from a click on the nested button.
    expect(onViewDetails).toHaveBeenCalledTimes(1);
  });

  it('hides the participation action for a CANCELLED session', () => {
    render(
      <SessionCard
        session={makeSession({ status: 'CANCELLED' })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.getByRole('button', { name: /view details/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /join|leave/i })).not.toBeInTheDocument();
  });

  it('disables the participation action while pending', () => {
    render(
      <SessionCard
        session={makeSession({ id: 42 })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={(sessionId) => sessionId === 42}
      />,
    );
    expect(screen.getByRole('button', { name: /join/i })).toBeDisabled();
  });

  // CLIENT-SESSION-23 — jsdom has no layout engine, so these pin the classes that produce the
  // behavior (Storybook "ActionsStickToBottomInStretchedRow"/"LongLocationName" show it rendered).
  it.each(['full', 'compact'] as const)(
    'pins the action row to the bottom of the card at size=%s (mt-auto in a flex-column wrapper)',
    (size) => {
      render(
        <SessionCard
          size={size}
          session={makeSession()}
          sportsByKey={sportsByKey}
          currentUserId="user-2"
          onViewDetails={() => {}}
          onParticipationAction={noopParticipationAction}
          isParticipationActionPending={noPendingAction}
        />,
      );
      const actionsRow = screen.getByRole('button', { name: /view details/i }).parentElement!;
      expect(actionsRow).toHaveClass('mt-auto');
      expect(actionsRow.parentElement).toHaveClass('flex', 'flex-col');
    },
  );

  it('renders the location on a single ellipsised line, with the full name as a title', () => {
    const longName = 'Riverside Indoor Multi-Sport Courts & Community Recreation Centre, Building B';
    render(
      <SessionCard
        session={makeSession({ location: { ...location, name: longName } })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    const locationText = screen.getByText(longName);
    expect(locationText).toHaveClass('truncate', 'min-w-0');
    expect(locationText).toHaveAttribute('title', longName);
  });

  it('shows "Location pending" with no title attribute for a PREPARING session without a location', () => {
    render(
      <SessionCard
        session={makeSession({ status: 'PREPARING', location: null })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    const pending = screen.getByText('Location pending');
    expect(pending).toHaveClass('truncate');
    expect(pending).not.toHaveAttribute('title');
  });
});

describe('SessionCard time line (CLIENT-SESSION-30)', () => {
  const renderCard = (session: Session) =>
    render(
      <SessionCard
        session={session}
        sportsByKey={sportsByKey}
        currentUserId="someone-else"
        onViewDetails={vi.fn()}
        onParticipationAction={vi.fn()}
        isParticipationActionPending={() => false}
      />,
    );

  it('shows the start and end in 24h, with the full range as the title', () => {
    renderCard(makeSession({ scheduledStart: '2026-08-01T19:00:00', scheduledEndAt: '2026-08-01T21:30:00' }));
    const range = screen.getByText(/19:00 – 21:30/);
    expect(range).toHaveAttribute('title', range.textContent ?? '');
    expect(screen.queryByText(/PM|AM/)).not.toBeInTheDocument();
  });

  it('shows only the start when the session has no end time', () => {
    renderCard(makeSession({ scheduledStart: '2026-08-01T19:00:00', scheduledEndAt: null }));
    expect(screen.getByText(/19:00/)).toBeInTheDocument();
    expect(screen.queryByText(/–/)).not.toBeInTheDocument();
  });

  it('adds the end date when the session ends on another day', () => {
    renderCard(makeSession({ scheduledStart: '2026-08-01T22:00:00', scheduledEndAt: '2026-08-02T01:00:00' }));
    expect(screen.getByText(/22:00 – Aug 2, 01:00/)).toBeInTheDocument();
  });
});

describe('SessionCard game mood and gender split (CLIENT-SESSION-34)', () => {
  const renderCard = (overrides: Partial<Session>, size?: 'compact' | 'full') =>
    render(
      <SessionCard
        session={makeSession(overrides)}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
        size={size}
      />,
    );

  it('shows the mood number next to the participant count, with the full wording as its name', () => {
    renderCard({ gameMood: 9 });
    const badge = screen.getByLabelText('Game mood 9 · Competitive');
    expect(badge).toHaveTextContent('9');
    expect(badge).toHaveAttribute('title', '9 · Competitive');
  });

  it('tints the badge by level with the mood tokens', () => {
    const { unmount } = renderCard({ gameMood: 2 });
    expect(screen.getByLabelText(/Game mood 2/).className).toContain('bg-mood-low');
    unmount();
    const second = renderCard({ gameMood: 5 });
    expect(screen.getByLabelText(/Game mood 5/).className).toContain('bg-mood-mid');
    second.unmount();
    renderCard({ gameMood: 10 });
    expect(screen.getByLabelText(/Game mood 10/).className).toContain('bg-mood-high');
  });

  it('shows the gender split of the open seats on the full card', () => {
    renderCard({ maleSlots: 4, femaleSlots: 4 });
    expect(screen.getByText('Open: 4 male - 4 female')).toBeInTheDocument();
  });

  it('shows nothing about gender when none is reserved, and not on the compact card', () => {
    const { unmount } = renderCard({ maleSlots: null, femaleSlots: null });
    expect(screen.queryByText(/Open:/)).not.toBeInTheDocument();
    unmount();
    renderCard({ maleSlots: 2, femaleSlots: 1 }, 'compact');
    expect(screen.queryByText(/Open:/)).not.toBeInTheDocument();
    // …but the mood badge is on both sizes.
    expect(screen.getByLabelText(/Game mood 5/)).toBeInTheDocument();
  });

  it('a title-less session shows the "<Sport> session" fallback title', () => {
    renderCard({ title: null });
    expect(screen.getByText('Basketball session')).toBeInTheDocument();
  });
});

describe('SessionCard participation questions (CLIENT-GL-51)', () => {
  const caller = (status: 'JOINED' | 'REQUESTED' | 'INVITED') => ({
    id: 1,
    sessionId: 1,
    userId: 'user-1',
    userFullName: '',
    userAvatarUrl: null,
    status,
    rejectReason: null,
    createdAt: '2026-07-01T10:00:00Z',
  });
  const show = (status: 'JOINED' | 'REQUESTED' | 'INVITED', onParticipationAction = vi.fn(), onViewDetails = vi.fn()) => {
    render(
      <SessionCard
        session={makeSession({ scheduledStart: new Date(Date.now() + 2 * 86_400_000).toISOString(), callerParticipation: caller(status) })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={onViewDetails}
        onParticipationAction={onParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );
    return { onParticipationAction, onViewDetails };
  };

  it('Leave asks "Are you leaving?" first: Stay sends nothing, Leave sends once', async () => {
    const user = userEvent.setup();
    const { onParticipationAction, onViewDetails } = show('JOINED');
    await user.click(screen.getByRole('button', { name: /leave/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Are you leaving?' });
    expect(onParticipationAction).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
    expect(onParticipationAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /leave/i }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Are you leaving?' })).getByRole('button', { name: 'Leave' }));
    expect(onParticipationAction).toHaveBeenCalledTimes(1);
    expect(onParticipationAction).toHaveBeenCalledWith(1, 'LEAVE');
    expect(onViewDetails).not.toHaveBeenCalled(); // the questions never open the card's details
  });

  it('Cancel asks "Cancel your request?" first: Keep waiting sends nothing, Cancel sends once', async () => {
    const user = userEvent.setup();
    const { onParticipationAction, onViewDetails } = show('REQUESTED');
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel your request?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep waiting' }));
    expect(onParticipationAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Cancel your request?' })).getByRole('button', { name: 'Cancel' }));
    expect(onParticipationAction).toHaveBeenCalledTimes(1);
    expect(onParticipationAction).toHaveBeenCalledWith(1, 'CANCEL');
    expect(onViewDetails).not.toHaveBeenCalled();
  });

  it('Accept goes straight through, with no question', async () => {
    const user = userEvent.setup();
    const { onParticipationAction } = show('INVITED');
    await user.click(screen.getByRole('button', { name: /accept/i }));
    expect(onParticipationAction).toHaveBeenCalledWith(1, 'ACCEPT');
  });

  it('shows no Leave within 15 minutes of the start', () => {
    render(
      <SessionCard
        session={makeSession({ scheduledStart: new Date(Date.now() + 10 * 60_000).toISOString(), callerParticipation: caller('JOINED') })}
        sportsByKey={sportsByKey}
        currentUserId="user-2"
        onViewDetails={() => {}}
        onParticipationAction={() => {}}
        isParticipationActionPending={noPendingAction}
      />,
    );
    expect(screen.queryByRole('button', { name: /leave/i })).not.toBeInTheDocument();
  });
});

describe('SessionCard: a group session (CLIENT-GROUP-SESSION-1)', () => {
  const render_ = (session: Session) =>
    render(
      <SessionCard
        session={session}
        sportsByKey={sportsByKey}
        currentUserId="user-9"
        onViewDetails={() => {}}
        onParticipationAction={noopParticipationAction}
        isParticipationActionPending={noPendingAction}
      />,
    );

  it('shows only how many have joined: no capacity, even with a real one', () => {
    render_(makeSession({ groupId: 5, participantCount: 7, capacity: 12 }));
    expect(screen.getByText('7 joined')).toBeInTheDocument();
    expect(screen.queryByText(/7\/12/)).not.toBeInTheDocument();
    expect(screen.queryByText(/participant/i)).not.toBeInTheDocument();
  });

  it('hides the gender split of open seats', () => {
    render_(makeSession({ groupId: 5, maleSlots: 2, femaleSlots: 1 }));
    expect(screen.queryByText(/Open:/)).not.toBeInTheDocument();
  });

  it('leaves a standalone session as it was: capacity and the gender split', () => {
    render_(makeSession({ groupId: null, participantCount: 3, capacity: 10, maleSlots: 2, femaleSlots: 1 }));
    expect(screen.getByText('3/10 participants')).toBeInTheDocument();
    expect(screen.getByText(/Open:/)).toBeInTheDocument();
  });
});
