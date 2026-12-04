import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import type { Location } from '@/shared/types/location';
import type { Session, SessionStatus } from '@/shared/types/session';
import { UpcomingMatches } from './UpcomingMatches';

const sportsByKey: Record<SportKey, SportProfile> = {
  football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  basketball: {
    key: 'basketball',
    label: 'Basketball',
    iconUrl: '/images/sports/basketball.png',
    colorRamp: 'coral',
  },
  tennis: { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
};

const SPORT_ID: Record<SportKey, number> = { football: 5, basketball: 6, tennis: 2 };

function makeLocation(name: string): Location {
  return {
    id: 1,
    sportId: 5,
    sportName: 'Football',
    name,
    address: null,
    latitude: null,
    longitude: null,
    sourceMapsUrl: null,
    claimedByVendorId: null,
    createdBy: 'user-1',
    createdAt: '2026-06-01T10:00:00Z',
    updatedAt: '2026-06-01T10:00:00Z',
  };
}

const makeMatch = (
  id: number,
  sport: SportKey,
  title: string,
  status: SessionStatus = 'SCHEDULED',
): Session => ({
  groupId: null,
  sessionType: 'STANDALONE',
  createdBy: 'user-1',
  createdByFullName: 'Jordan Lee',
  sportId: SPORT_ID[sport],
  sportName: sport,
  title,
  description: null,
  location: makeLocation('Central Turf Park'),
  locationNote: null,
  scheduledStart: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  scheduledEndAt: null,
  status,
  cancelReason: null,
  cancelledBy: null,
  cancelledByFullName: null,
  cancelledAt: null,
  participantCount: 1,
  capacity: 10,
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
  createdAt: '2026-06-01T10:00:00Z',
  updatedAt: '2026-06-01T10:00:00Z',
  id,
});

const matches = [
  makeMatch(1, 'football', 'Warriors vs Riverside'),
  makeMatch(2, 'basketball', 'Sunday pickup run', 'ONGOING'),
  makeMatch(3, 'tennis', 'Singles ladder match', 'CANCELLED'),
];

const renderMatches = (
  overrides: Partial<React.ComponentProps<typeof UpcomingMatches>> = {},
) =>
  render(
    <UpcomingMatches
      matches={matches}
      activeSport="all"
      sportsByKey={sportsByKey}
      currentUserId="user-2"
      onSeeAll={() => {}}
      onViewDetails={() => {}}
      onCreateMatch={() => {}}
      onJoinMatch={() => {}}
      onParticipationAction={() => {}}
      isParticipationActionPending={() => false}
      {...overrides}
    />,
  );

const getCtas = () => screen.getAllByRole('button', { name: /View details/ });

describe('UpcomingMatches', () => {
  it('shows all matches when activeSport is "all"', () => {
    renderMatches();
    expect(getCtas()).toHaveLength(3);
    expect(screen.getByText('Warriors vs Riverside')).toBeInTheDocument();
    expect(screen.getAllByText('Central Turf Park')).toHaveLength(3); // location row on every match
  });

  it('filters matches by the active sport', () => {
    renderMatches({ activeSport: 'football' });
    expect(getCtas()).toHaveLength(1);
    expect(screen.queryByText('Sunday pickup run')).not.toBeInTheDocument();
  });

it('disables the empty-state Join/Create CTAs until the sports list is known (PROFILE-12)', () => {    renderMatches({ matches: [], isSportsReady: false });    expect(screen.getByRole('button', { name: 'Join a match' })).toBeDisabled();    expect(screen.getByRole('button', { name: 'Create a match' })).toBeDisabled();  });  it('enables the empty-state Join/Create CTAs by default', () => {    renderMatches({ matches: [] });    expect(screen.getByRole('button', { name: 'Join a match' })).toBeEnabled();    expect(screen.getByRole('button', { name: 'Create a match' })).toBeEnabled();  });
  it('renders the empty state for a sport with no matches', () => {
    renderMatches({ matches: matches.filter((m) => m.sportId !== SPORT_ID.tennis), activeSport: 'tennis' });
    expect(screen.getByText('No upcoming sessions.')).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /View details/ })).toHaveLength(0);
    // Header and "See all" survive the empty state (mockup parity)
    expect(screen.getByText('Upcoming')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'See all' })).toBeInTheDocument();
  });

  it('renders "Create a match"/"Join a match" only in the empty state, wired to their own callbacks', async () => {
    const user = userEvent.setup();
    const onCreateMatch = vi.fn();
    const onJoinMatch = vi.fn();

    // Populated list — neither CTA renders.
    renderMatches({ onCreateMatch, onJoinMatch });
    expect(screen.queryByRole('button', { name: 'Create a match' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join a match' })).not.toBeInTheDocument();

    // Empty state — both render and call their own prop.
    renderMatches({
      matches: matches.filter((m) => m.sportId !== SPORT_ID.tennis),
      activeSport: 'tennis',
      onCreateMatch,
      onJoinMatch,
    });
    await user.click(screen.getByRole('button', { name: 'Create a match' }));
    expect(onCreateMatch).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Join a match' }));
    expect(onJoinMatch).toHaveBeenCalledTimes(1);
  });

  it('shows a distinct status label per session status', () => {
    renderMatches();
    expect(screen.getByText('Scheduled')).toBeInTheDocument();
    expect(screen.getByText('Ongoing')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
  });

  it('reports the session id from the "View details" CTA', async () => {
    const user = userEvent.setup();
    const onViewDetails = vi.fn();
    renderMatches({ onViewDetails });

    await user.click(screen.getByRole('button', { name: /Warriors vs Riverside — View details/ }));
    expect(onViewDetails).toHaveBeenCalledWith(1);

    await user.click(screen.getByRole('button', { name: /Singles ladder match/ }));
    expect(onViewDetails).toHaveBeenCalledWith(3);
  });

  it('"See all" calls onSeeAll', async () => {
    const user = userEvent.setup();
    const onSeeAll = vi.fn();
    renderMatches({ onSeeAll });
    await user.click(screen.getByRole('button', { name: 'See all' }));
    expect(onSeeAll).toHaveBeenCalledTimes(1);
  });

  const six = Array.from({ length: 6 }, (_, i) => makeMatch(100 + i, 'football', `Round ${i}`));

  it('caps visible matches at 4 by default', () => {
    renderMatches({ matches: six });
    expect(getCtas()).toHaveLength(4);
  });

  it('respects a custom maxVisible cap', () => {
    renderMatches({ matches: six, maxVisible: 2 });
    expect(getCtas()).toHaveLength(2);
  });

  // SPORT-1: sportsByKey is real now, so a match's sport isn't guaranteed to
  // have a resolved profile the way the old always-3-sport mock guaranteed —
  // same "render without a badge, not crash" fallback PostCard already uses.
  it('renders without a sport badge, not crashing, when sportsByKey has no entry for the match', () => {
    renderMatches({ sportsByKey: {} as Record<SportKey, SportProfile> });
    expect(getCtas()).toHaveLength(3);
    expect(screen.getByText('Warriors vs Riverside')).toBeInTheDocument();
  });

  it('falls back to "{sportName} session" when title is null', () => {
    renderMatches({ matches: [{ ...matches[0], title: null }] });
    expect(screen.getByText('football session')).toBeInTheDocument();
  });

  it('shows a Join action for a SCHEDULED match the caller has no row on, and calls onParticipationAction', async () => {
    const user = userEvent.setup();
    const onParticipationAction = vi.fn();
    renderMatches({ matches: [matches[0]], onParticipationAction });
    await user.click(screen.getByRole('button', { name: /Warriors vs Riverside — Join/ }));
    expect(onParticipationAction).toHaveBeenCalledWith(1, 'JOIN');
  });

  it('hides the participation action for a CANCELLED match', () => {
    renderMatches({ matches: [matches[2]] });
    expect(screen.getByRole('button', { name: /Singles ladder match/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /join|leave/i })).not.toBeInTheDocument();
  });

  it('disables the participation action while pending', () => {
    renderMatches({ matches: [matches[0]], isParticipationActionPending: (id) => id === 1 });
    expect(screen.getByRole('button', { name: /Warriors vs Riverside — Join/ })).toBeDisabled();
  });

  it('hides Leave for the session creator, even when JOINED', () => {
    const joinedByCreator: Session = {
      ...matches[0],
      callerParticipation: {
        id: 1,
        sessionId: 1,
        userId: 'user-1',
        userFullName: '',
        userAvatarUrl: null,
        status: 'JOINED',
        rejectReason: null,
        createdAt: '2026-06-01T10:00:00Z',
      },
    };
    renderMatches({ matches: [joinedByCreator], currentUserId: 'user-1' }); // matches createdBy
    expect(screen.queryByRole('button', { name: /leave/i })).not.toBeInTheDocument();
  });

  it('clicking the card itself opens details too, without double-firing when a nested button is clicked', async () => {
    const user = userEvent.setup();
    const onViewDetails = vi.fn();
    const onParticipationAction = vi.fn();
    renderMatches({ matches: [matches[0]], onViewDetails, onParticipationAction });

    await user.click(screen.getByText('Warriors vs Riverside'));
    expect(onViewDetails).toHaveBeenCalledWith(1);
    expect(onViewDetails).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Warriors vs Riverside — Join/ }));
    expect(onParticipationAction).toHaveBeenCalledWith(1, 'JOIN');
    // The card's own click handler must not also fire from a click on the nested button.
    expect(onViewDetails).toHaveBeenCalledTimes(1);
  });
});
