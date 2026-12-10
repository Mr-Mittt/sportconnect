import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import badminton from '../recordSchema/badminton-record-schema-v1.json';
import { parseRecordSchema, type RecordSchema } from '../recordSchema';
import type { PlayerNames } from '../resultDisplay';
import type { SessionRecord } from '../resultTypes';
import { ProposeRankedAction } from './ProposeRankedAction';

const schema = parseRecordSchema(badminton) as RecordSchema;

const names: PlayerNames = new Map([
  ['a', { name: 'Alice', avatarUrl: null }],
  ['b', { name: 'Bob', avatarUrl: null }],
  ['c', { name: 'Carol', avatarUrl: null }],
  ['d', { name: 'Dan', avatarUrl: null }],
]);

function normalGame(
  first: string[] = ['a', 'b'],
  second: string[] = ['c', 'd'],
  scores: [number | null, number | null] = [21, 15],
): SessionRecord {
  return {
    id: 5,
    data: {
      teams: [
        { players: first, scores: [scores[0]] },
        { players: second, scores: [scores[1]] },
      ],
    },
    createdBy: 'a',
    createdAt: '',
    updatedBy: null,
    updatedAt: '',
    isRanked: false,
    status: 'NORMAL',
    ranking: null,
  };
}

function renderAction(props: Partial<React.ComponentProps<typeof ProposeRankedAction>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(['session', 'records', 7], [normalGame()]);
  render(
    <QueryClientProvider client={queryClient}>
      <ProposeRankedAction
        sessionId={7}
        record={normalGame()}
        schema={schema}
        names={names}
        locale="en"
        currentUserId="b"
        canEdit
        copy={{ recordId: 9, label: 'Copy result id' }}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { queryClient };
}

// CLIENT-SESSION-79: the trophy is an item of the row's three-dot menu.
const openMenu = async (user = userEvent.setup()) => {
  await user.click(screen.getByRole('button', { name: 'Result actions' }));
};
const trophy = () => screen.queryByRole('menuitem', { name: 'Propose as a ranked game' });
/** Opens the menu and chooses the trophy item: the propose dialog opens. */
const openPropose = async (user = userEvent.setup()) => {
  await openMenu(user);
  await user.click(trophy()!);
};
const scoreInputs = () => screen.getAllByRole('spinbutton');

function reject(code: string, status = 409) {
  return Object.assign(new Error('x'), {
    isAxiosError: true,
    response: { status, data: { message: 'x', errorCode: code } },
  });
}

describe('ProposeRankedAction', () => {
  let post: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    post = vi.spyOn(apiClient, 'post');
  });
  afterEach(() => vi.restoreAllMocks());

  describe('who gets the trophy', () => {
    it('a named player who can edit', async () => {
      renderAction();
      await openMenu();
      expect(trophy()).toBeInTheDocument();
      expect(screen.getByRole('menuitem', { name: 'Copy result id' })).toBeInTheDocument();
    });

    it.each([
      ['is not named in the game', { currentUserId: 'z' }],
      ['cannot edit', { canEdit: false }],
      ['is anonymous', { currentUserId: undefined }],
    ])('nobody who %s', async (_label, props) => {
      renderAction(props as Partial<React.ComponentProps<typeof ProposeRankedAction>>);
      await openMenu();
      expect(trophy()).toBeNull();
    });

    it('a game with sides of different size gets a disabled crossed trophy that says why', async () => {
      renderAction({ record: normalGame(['a', 'b'], ['c']) });
      await openMenu();
      expect(trophy()).toBeNull();
      expect(
        screen.getByRole('menuitem', {
          name: 'Cannot be a ranked game: the two sides do not have the same number of players',
        }),
      ).toHaveAttribute('data-disabled');
    });
  });

  describe('the propose dialog', () => {
    it('shows the players read-only and the score editable, saved with the proposal', async () => {
      renderAction();
      await openPropose();
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('Propose as a ranked game')).toBeInTheDocument();
      expect(
        within(dialog)
          .getAllByTestId('propose-player')
          .map((p) => p.textContent),
      ).toEqual(['Alice', 'Bob', 'Carol', 'Dan']);
      expect(within(dialog).queryByRole('combobox')).toBeNull();
      expect(scoreInputs().map((input) => (input as HTMLInputElement).value)).toEqual(['21', '15']);
    });

    it('posts the players and the edited score, closes, and replaces the cached record', async () => {
      const proposed: SessionRecord = {
        ...normalGame(),
        status: 'PROPOSED',
        ranking: { requestedBy: 'b', confirmedBy: ['b'] },
      };
      post.mockResolvedValue({ data: { data: proposed } });
      const { queryClient } = renderAction();
      const user = userEvent.setup();
      await openPropose(user);
      const [first] = scoreInputs();
      await user.clear(first);
      await user.type(first, '22');
      await user.click(screen.getByRole('button', { name: 'Propose' }));
      await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
      expect(post).toHaveBeenCalledWith('/sessions/7/records/5/ranking-request', {
        playerIds: ['a', 'b', 'c', 'd'],
        data: {
          teams: [
            { players: ['a', 'b'], scores: [22] },
            { players: ['c', 'd'], scores: [15] },
          ],
        },
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(queryClient.getQueryData<SessionRecord[]>(['session', 'records', 7])?.[0].status).toBe(
        'PROPOSED',
      );
    });

    it('refuses equal scores in a sport that allows no draws, with its own message, without calling the server', async () => {
      renderAction({ record: normalGame(['a', 'b'], ['c', 'd'], [21, 21]) });
      const user = userEvent.setup();
      await openPropose(user);
      await user.click(screen.getByRole('button', { name: 'Propose' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "The scores can't be equal: this sport has no draws.",
      );
      expect(post).not.toHaveBeenCalled();
    });

    it('refuses a game with no score without calling the server', async () => {
      renderAction({ record: normalGame(['a', 'b'], ['c', 'd'], [null, null]) });
      const user = userEvent.setup();
      await openPropose(user);
      await user.click(screen.getByRole('button', { name: 'Propose' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Enter the score of both teams.');
      expect(post).not.toHaveBeenCalled();
    });

    it.each([
      [
        'SESSION_RECORD_RANKING_PLAYERS_CHANGED',
        'The players of this game changed. Reload it and propose again.',
      ],
      [
        'SESSION_RECORD_RANKING_ALREADY_REQUESTED',
        'This game is already a ranked game or waiting to become one.',
      ],
      [
        'SESSION_RECORD_RANKING_NOT_RANKABLE',
        "This game can't be a ranked game: both sides need the same number of players and a score with a winner.",
      ],
      [
        'SESSION_RECORD_RANKING_PROPOSER_NOT_A_PLAYER',
        'Only a player named in this game can propose it as a ranked game.',
      ],
    ])('shows the localized text of %s and keeps the dialog open', async (code, text) => {
      post.mockRejectedValue(reject(code));
      renderAction();
      const user = userEvent.setup();
      await openPropose(user);
      await user.click(screen.getByRole('button', { name: 'Propose' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(text);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('Cancel closes without sending anything', async () => {
      renderAction();
      const user = userEvent.setup();
      await openPropose(user);
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(post).not.toHaveBeenCalled();
    });

    it('starts from the stored score every time it opens (an unsent edit is dropped)', async () => {
      renderAction();
      const user = userEvent.setup();
      await openPropose(user);
      const [first] = scoreInputs();
      await user.clear(first);
      await user.type(first, '30');
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await openPropose(user);
      expect((scoreInputs()[0] as HTMLInputElement).value).toBe('21');
    });
  });
});
