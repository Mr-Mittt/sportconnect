import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import badminton from '../recordSchema/badminton-record-schema-v1.json';
import { parseRecordSchema, type RecordSchema } from '../recordSchema';
import type { PlayerNames } from '../resultDisplay';
import type { RankingStatus, SessionRecord } from '../resultTypes';
import { RankedRowActions } from './RankedRowActions';

const schema = parseRecordSchema(badminton) as RecordSchema;

const names: PlayerNames = new Map([
  ['a', { name: 'Alice', avatarUrl: null }],
  ['b', { name: 'Bob', avatarUrl: null }],
  ['c', { name: 'Carol', avatarUrl: null }],
  ['d', { name: 'Dan', avatarUrl: null }],
]);

function rankedGame(status: RankingStatus, confirmedBy: string[], requestedBy = 'a'): SessionRecord {
  return {
    id: 5,
    data: {
      teams: [
        { players: ['a', 'b'], scores: [21] },
        { players: ['c', 'd'], scores: [15] },
      ],
    },
    createdBy: 'a',
    createdAt: '',
    updatedBy: null,
    updatedAt: '',
    isRanked: true,
    status,
    ranking: { requestedBy, confirmedBy },
  };
}

function renderActions(props: Partial<React.ComponentProps<typeof RankedRowActions>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(['session', 'records', 7], [rankedGame('PREPARED', ['a'])]);
  render(
    <QueryClientProvider client={queryClient}>
      <RankedRowActions
        sessionId={7}
        record={rankedGame('PREPARED', ['a'])}
        schema={schema}
        names={names}
        currentUserId="b"
        canEdit
        copy={<span>copy</span>}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { queryClient };
}

const confirmButton = () => screen.queryByRole('button', { name: 'Confirm this ranked game' });

describe('RankedRowActions', () => {
  let post: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    post = vi.spyOn(apiClient, 'post');
  });
  afterEach(() => vi.restoreAllMocks());

  describe('who gets the confirm button', () => {
    it('a named player who has not confirmed, on a prepared or a proposed game', () => {
      renderActions();
      expect(confirmButton()).toBeInTheDocument();
    });

    it.each([
      ['has already confirmed', { currentUserId: 'a' }],
      ['is not named in the game', { currentUserId: 'z' }],
      ['cannot edit (not joined, or the window is closed)', { canEdit: false }],
      ['is anonymous', { currentUserId: undefined }],
      ['sees a verified game (nobody left to confirm)', { record: rankedGame('VERIFIED', ['a']) }],
    ])('nobody who %s', (_label, props) => {
      renderActions(props as Partial<React.ComponentProps<typeof RankedRowActions>>);
      expect(confirmButton()).toBeNull();
    });

    it('never shows the red cross while the server cannot decline (SESSION-89)', () => {
      renderActions();
      expect(screen.queryByRole('button', { name: 'Decline this ranked game' })).toBeNull();
    });
  });

  it('keeps the details button and the copy button for everyone', () => {
    renderActions({ currentUserId: 'z', canEdit: false });
    expect(screen.getByRole('button', { name: 'Game details' })).toBeInTheDocument();
    expect(screen.getByText('copy')).toBeInTheDocument();
  });

  describe('the details popover', () => {
    it('says who prepared a PREPARED game, the count, and who confirmed or waits', async () => {
      renderActions();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Game details' }));
      const details = await screen.findByTestId('ranked-details');
      expect(within(details).getByText('Prepared ranked game')).toBeInTheDocument();
      expect(
        within(details).getByText(/Alice prepared this game\. 1 of 4 players confirmed\./),
      ).toBeInTheDocument();
      const items = within(details).getAllByRole('listitem').map((li) => li.textContent);
      expect(items).toEqual(['AliceConfirmed', 'BobWaiting', 'CarolWaiting', 'DanWaiting']);
    });

    it('says a PROPOSED game counts as a normal game until everyone confirms', async () => {
      renderActions({ record: rankedGame('PROPOSED', ['a']) });
      await userEvent.setup().click(screen.getByRole('button', { name: 'Game details' }));
      const details = await screen.findByTestId('ranked-details');
      expect(within(details).getByText('Waiting for confirmation')).toBeInTheDocument();
      expect(within(details).getByText(/counts as a normal game/)).toBeInTheDocument();
    });

    it('says a VERIFIED game counts for the leaderboards', async () => {
      renderActions({ record: rankedGame('VERIFIED', ['a', 'b', 'c', 'd']) });
      await userEvent.setup().click(screen.getByRole('button', { name: 'Game details' }));
      const details = await screen.findByTestId('ranked-details');
      expect(within(details).getByText('Ranking game')).toBeInTheDocument();
      expect(within(details).getByText('Confirmed by all 4 players. It counts for the leaderboards.')).toBeInTheDocument();
    });
  });

  describe('the confirmation dialog', () => {
    it('shows who proposes, the players, who confirmed and who is still thinking', async () => {
      renderActions();
      await userEvent.setup().click(confirmButton()!);
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('Alice proposes a ranked game')).toBeInTheDocument();
      expect(within(dialog).getByTestId('ranked-dialog-players')).toHaveTextContent('Alice Bob vs Carol Dan');
      expect(within(dialog).getByTestId('ranked-dialog-confirmed')).toHaveTextContent('Alice');
      expect(within(dialog).getByTestId('ranked-dialog-waiting')).toHaveTextContent('Bob, Carol, Dan');
      expect(within(dialog).getByRole('button', { name: 'Wait' })).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: "Let's go" })).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Next time, bro' })).toBeNull();
    });

    it('Wait closes it and sends nothing', async () => {
      renderActions();
      const user = userEvent.setup();
      await user.click(confirmButton()!);
      await user.click(await screen.findByRole('button', { name: 'Wait' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(post).not.toHaveBeenCalled();
    });

    it("Let's go posts the confirmation for the record, closes, and replaces the cached record", async () => {
      const verified = rankedGame('PREPARED', ['a', 'b']);
      post.mockResolvedValue({ data: { data: verified } });
      const { queryClient } = renderActions();
      const user = userEvent.setup();
      await user.click(confirmButton()!);
      await user.click(await screen.findByRole('button', { name: "Let's go" }));
      await waitFor(() => expect(post).toHaveBeenCalledWith('/sessions/7/records/5/verify'));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(queryClient.getQueryData<SessionRecord[]>(['session', 'records', 7])?.[0].ranking?.confirmedBy).toEqual([
        'a',
        'b',
      ]);
    });

    it('keeps the dialog open and shows the localized refusal when the server says no', async () => {
      post.mockRejectedValue(
        Object.assign(new Error('x'), {
          isAxiosError: true,
          response: { status: 403, data: { message: 'x', errorCode: 'SESSION_RECORD_VERIFY_NOT_A_PLAYER' } },
        }),
      );
      renderActions();
      const user = userEvent.setup();
      await user.click(confirmButton()!);
      await user.click(await screen.findByRole('button', { name: "Let's go" }));
      const alert = await screen.findByRole('alert');
      expect(alert).toBeInTheDocument();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });
});
